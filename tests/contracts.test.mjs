import { test } from "node:test";
import assert from "node:assert/strict";
import SwaggerParser from "@apidevtools/swagger-parser";
import { Parser } from "@asyncapi/parser";
import {
  check,
  compiler,
  json,
  read,
  yaml,
} from "../harness/scripts/schema.mjs";

const path = "docs/contracts/";
const api = yaml(path + "openapi.yaml");
const asyncDoc = read(path + "asyncapi.yaml");
const ws = yaml(path + "asyncapi.yaml");
const protocol = read(path + "PROTOCOL.md");
const examples = json("tests/fixtures/messages.json");
const operations = Object.values(api.paths).flatMap((x) => Object.values(x));
const names = [
  "openSession",
  "readState",
  "createRoom",
  "joinRoom",
  "startRoom",
  "leaveRoom",
  "enqueue",
  "cancelTicket",
  "investigate",
  "submit",
  "readResult",
  "acceptRematch",
];
const schemas = api.components.schemas;
const deref = await SwaggerParser.validate(structuredClone(api), {
  resolve: { external: false },
});
const engine = compiler();
const validators = Object.fromEntries(
  Object.entries(deref.components.schemas).map(([name, schema]) => [
    name,
    engine.compile(schema),
  ]),
);
const signal = engine.compile(ws.components.messages.Change.payload);
const analytic = engine.compile(json(path + "analytics.schema.json"));
const reject = (validate, ...cases) => {
  for (const data of cases) assert(!validate(data), "invalid payload accepted");
};

test("OpenAPI and AsyncAPI validate, all references local", async () => {
  for (const source of [api, ws]) {
    for (const match of JSON.stringify(source).matchAll(/"\$ref":"([^"]+)"/g))
      assert(match[1].startsWith("#/"));
  }
  const { document, diagnostics } = await new Parser().parse(asyncDoc);
  assert(
    document && !diagnostics.some((d) => d.severity <= 1),
    diagnostics.map((d) => d.message).join("; "),
  );
  assert.equal(api.info.version, ws.info.version);
  assert.deepEqual(
    operations.map((x) => x.operationId).sort(),
    names.slice().sort(),
  );
});

test("every write restricted, only terminated result may expose solution", () => {
  const bodyMap = {
    joinRoom: "Join",
    leaveRoom: "Leave",
    investigate: "Investigation",
    submit: "Submission",
  };
  for (const item of Object.values(api.paths))
    for (const [method, op] of Object.entries(item)) {
      const session = op.operationId === "openSession",
        read = method === "get";
      assert.deepEqual(
        op.security,
        session ? [] : read ? [{ guest: [] }] : [{ guest: [], csrf: [] }],
      );
      const headers = (op.parameters || [])
        .map((p) => api.components.parameters[p.$ref.split("/").pop()])
        .filter((p) => p.in === "header" && p.required);
      assert.deepEqual(
        headers.map((h) => h.name),
        session ? ["X-Love-Client"] : read ? [] : ["Idempotency-Key"],
      );
      const bodyType = op.requestBody?.content["application/json"].schema.$ref
        .split("/")
        .pop();
      assert.equal(bodyType, bodyMap[op.operationId]);
      const output = op.responses[200].content["application/json"].schema.$ref;
      assert.equal(
        output,
        "#/components/schemas/" +
          (session
            ? "Session"
            : op.operationId === "readResult"
              ? "Result"
              : "State"),
      );
      if (bodyType) assert.equal(op.requestBody.required, true);
    }
  for (const name of ["Session", "State", "Submission", "Investigation"]) {
    const schema = JSON.stringify(deref.components.schemas[name]);
    assert(
      !/"(solution|correctAnswerId|keyClueIds|explanation|clues|grade|score|winner|playerId)"/.test(
        schema,
      ),
    );
  }
  assert.deepEqual(Object.keys(schemas.OpponentProgress.properties).sort(), [
    "connected",
    "remainingTurns",
    "submitted",
  ]);
  for (const s of Object.values(schemas))
    if (s.type === "object") assert.equal(s.additionalProperties, false);
});

test("all state, request, result and error samples match closed schemas", () => {
  for (const [name, sample] of Object.entries(examples))
    if (validators[name]) check(validators[name], sample);
  for (const state of [
    examples.Session.state,
    examples.Queued,
    examples.Room,
    examples.Playing,
    examples.Finished,
  ])
    check(validators.State, state);
  for (const response of Object.values(api.components.responses)) {
    const schema = response.content["application/json"].schema;
    const validate = engine.compile(schema);
    for (const code of schema.properties.code.enum) {
      assert(protocol.includes(code));
      check(validate, { code, traceId: examples.Notification.eventId });
      reject(validate, {
        code,
        traceId: examples.Notification.eventId,
        hint: "private",
      });
    }
  }
});

test("server authority, turn limit and evidence cardinality", () => {
  const s = examples.Submission;
  check(validators.Submission, { ...s, evidenceIds: ["clue-01", "clue-02"] });
  reject(
    validators.Submission,
    ...[[], ["clue-01", "clue-01"], ["clue-01", "clue-02", "clue-03"]].map(
      (evidenceIds) => ({ ...s, evidenceIds }),
    ),
  );
  for (const field of [
    "playerId",
    "grade",
    "score",
    "elapsedMs",
    "remainingTurns",
    "submittedAtMs",
  ]) {
    reject(validators.Submission, { ...s, [field]: 1 });
    reject(validators.Investigation, { x: 0, y: 1, [field]: 1 });
  }
  reject(validators.Investigation, { x: -1, y: 0 }, { x: 1, y: 1.1 });
  reject(validators.Join, { code: 123456 }, { code: "11111" });
  reject(
    validators.Standing,
    { grade: "PERFECT", usedTurns: 1, elapsedMs: 5 },
    { grade: "CORRECT", usedTurns: 11, elapsedMs: 5 },
    { grade: "CORRECT", usedTurns: 2, elapsedMs: 180000 },
  );
  const { A, B, winner } = examples.Result;
  assert.deepEqual(
    [A.grade, A.usedTurns, B.grade, B.usedTurns, winner],
    ["CORRECT", 2, "PERFECT", 7, "B"],
  );
});

test("active state rejects preloaded answers, locked clues and opponent detail", () => {
  const p = examples.Playing;
  reject(
    validators.State,
    { ...p, puzzle: { ...p.puzzle, solution: examples.Result.solution } },
    { ...p, puzzle: { ...p.puzzle, clues: [] } },
    { ...p, self: { ...p.self, remainingTurns: -1 } },
    { ...p, opponent: { ...p.opponent, discovered: [] } },
    {
      ...p,
      self: {
        ...p.self,
        discovered: [{ ...p.self.discovered[0], type: "KEY_EVIDENCE" }],
      },
    },
  );
  const internal = json("tests/fixtures/case.json");
  reject(validators.PublicCase, internal);
  assert.deepEqual(schemas.PublicCase.properties.maxTurns, { const: 10 });
  assert.equal(internal.maxTurns, 10);
  assert.deepEqual(
    deref.components.schemas.Solution,
    json(path + "case.schema.json").properties.solution,
  );
});

test("private STOMP notification is server-only and matches protocol", () => {
  assert.equal(ws.servers.api.protocol, "wss");
  assert.equal(ws.servers.api.pathname, "/ws");
  assert.equal(ws.channels.personal.address, "/user/queue/events");
  assert.deepEqual(Object.keys(ws.channels), ["personal"]);
  assert.deepEqual(
    Object.values(ws.operations).map((op) => op.action),
    ["send"],
  );
  const values = ws.components.messages.Change.payload.properties.type.enum;
  assert.equal(values.length, 9);
  for (const type of values) {
    assert.match(type, /^[a-z]+\.[a-z]+\.v1$/);
    assert(protocol.includes(type));
    check(signal, { ...examples.Notification, type });
  }
  for (const key of [
    "clueId",
    "answerId",
    "hint",
    "playerId",
    "correctAnswerId",
    "grade",
  ])
    reject(signal, { ...examples.Notification, [key]: "private" });
});

test("analytics allowlist separates client and authoritative events", () => {
  check(analytic, examples.Event);
  const click = {
    ...examples.Event,
    source: "CLIENT",
    name: "donation_clicked",
  };
  delete click.gameId;
  delete click.seat;
  delete click.mode;
  check(analytic, click);
  reject(
    analytic,
    { ...examples.Event, source: "CLIENT" },
    { ...examples.Event, token: "private" },
    { ...click, amount: 10 },
    { ...click, account: "private" },
  );
});

test("golden verdict examples fit the result DTO, without executing a game engine", () => {
  const rows = json("tests/fixtures/verdict-vectors.json");
  const { gameId, caseId, version, solution } = examples.Result;
  assert.equal(rows.length, 9);
  for (const { scenario, ...result } of rows) {
    check(validators.Result, { gameId, caseId, version, solution, ...result });
    if (scenario === "owner-example")
      assert.deepEqual(
        { gameId, caseId, version, solution, ...result },
        examples.Result,
      );
  }
});

test("published field sets are explicit, and public and private boundaries align", () => {
  const internal = json(path + "case.schema.json").properties;
  const published = schemas.PublicCase.properties;
  assert.deepEqual(Object.keys(published).sort(), [
    "answers",
    "caseId",
    "description",
    "imageUrl",
    "maxTurns",
    "title",
    "version",
  ]);
  for (const name of Object.keys(published))
    assert.deepEqual(
      deref.components.schemas.PublicCase.properties[name],
      internal[name],
    );
  assert.deepEqual(Object.keys(schemas.Discovered.properties).sort(), [
    "clueId",
    "hint",
    "x",
    "y",
  ]);
  for (const name of Object.keys(schemas.Discovered.properties))
    assert.deepEqual(
      schemas.Discovered.properties[name],
      internal.clues.items.properties[name],
    );
  assert.deepEqual(
    schemas.Submission.properties.evidenceIds.items,
    internal.clues.items.properties.clueId,
  );
  assert.deepEqual(
    schemas.Submission.properties.answerId,
    internal.answers.items.properties.answerId,
  );
  assert.deepEqual(
    Object.keys(ws.components.messages.Change.payload.properties).sort(),
    ["eventId", "occurredAtMs", "revision", "type"],
  );
});

test("every analytics event has a documented source and valid minimal sample", () => {
  const spec = json(path + "analytics.schema.json");
  const definitions = read("docs/operations/METRICS.md");
  const seen = new Set();
  for (const shape of spec.oneOf) {
    const properties = shape.properties;
    for (const name of properties.name.enum) {
      assert(!seen.has(name));
      seen.add(name);
      assert(definitions.includes(name), name);
      const data = { name };
      for (const [key, field] of Object.entries(properties)) {
        if (key === "name") continue;
        data[key] =
          field.const ??
          field.enum?.[0] ??
          (field.format === "uuid"
            ? examples.Notification.eventId
            : field.minimum);
      }
      check(analytic, data);
      reject(analytic, {
        ...data,
        source: data.source === "CLIENT" ? "SERVER" : "CLIENT",
      });
    }
  }
  assert.equal(seen.size, 16);
});
