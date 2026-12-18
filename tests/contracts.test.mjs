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
  "askQuestion",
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
    askQuestion: "Question",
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
  for (const name of ["Session", "State", "Submission", "Question"]) {
    const schema = JSON.stringify(deref.components.schemas[name]);
    assert(
      !/"(solution|correctAnswerId|keyFactIds|explanation|facts|aliases|classification|confidence|grade|score|winner|playerId)"/.test(
        schema,
      ),
    );
  }
  assert.deepEqual(Object.keys(schemas.OpponentProgress.properties).sort(), [
    "completed",
    "connected",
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
  check(validators.Submission, examples.GiveUp);
  reject(
    validators.Submission,
    {},
    { giveUp: false },
    { ...s, giveUp: true },
    { giveUp: true, evidenceIds: [] },
  );
  check(validators.Submission, {
    ...s,
    evidenceIds: ["fact-9051", "fact-5072"],
  });
  reject(
    validators.Submission,
    ...[
      [],
      ["fact-9051", "fact-9051"],
      ["fact-9051", "fact-5072", "fact-1746"],
    ].map((evidenceIds) => ({ ...s, evidenceIds })),
  );
  for (const field of [
    "playerId",
    "questionCount",
    "usedTurns",
    "stage",
    "grade",
    "score",
    "elapsedMs",
    "remainingTurns",
    "submittedAtMs",
  ]) {
    reject(validators.Submission, { ...s, [field]: 1 });
    reject(validators.Question, { ...examples.Question, [field]: 1 });
  }
  check(validators.Question, examples.Question);
  reject(
    validators.Question,
    { x: 0.1, y: 0.2 },
    ...["", "  ", "a\nb", "가".repeat(161), null, 42].map((question) => ({
      question,
    })),
    ...["factId", "reply", "useGemini", "cacheHit", "type", "evidenceIds"].map(
      (field) => ({ ...examples.Question, [field]: true }),
    ),
  );
  reject(validators.Join, { code: 123456 }, { code: "11111" });
  reject(
    validators.Standing,
    { ...examples.Result.A, grade: "PERFECT" },
    { ...examples.Result.A, usedTurns: 11 },
    { ...examples.Result.A, elapsedMs: -1 },
    { ...examples.Result.A, questionCount: 0, usedTurns: 1 },
    { ...examples.Result.A, elapsedMs: null },
    { ...examples.Result.A, grade: "FORFEIT" },
  );
  const { A, B, winner } = examples.Result;
  assert.deepEqual(
    [A.grade, A.usedTurns, B.grade, B.usedTurns, winner],
    ["CORRECT", 2, "PERFECT", 7, "A"],
  );
});

test("active state rejects preloaded answers, unasked facts and opponent detail", () => {
  const p = examples.Playing;
  reject(
    validators.State,
    { ...p, puzzle: { ...p.puzzle, solution: examples.Result.solution } },
    { ...p, puzzle: { ...p.puzzle, facts: [] } },
    { ...p, self: { ...p.self, remainingTurns: -1 } },
    { ...p, opponent: { ...p.opponent, history: [] } },
    {
      ...p,
      self: {
        ...p.self,
        history: [{ ...p.self.history[0], type: "KEY_EVIDENCE" }],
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
  assert.equal(values.length, 10);
  assert(values.includes("game.restricted.v1"));
  assert(values.includes("game.answered.v1"));
  assert(values.includes("player.completed.v1"));
  assert(!values.includes("game.submitted.v1"));
  assert(!values.includes("game.progressed.v1"));
  for (const type of values) {
    assert.match(type, /^[a-z]+\.[a-z]+\.v1$/);
    assert(protocol.includes(type));
    check(signal, { ...examples.Notification, type });
  }
  for (const key of [
    "factId",
    "question",
    "reply",
    "aliases",
    "usedTurns",
    "remainingTurns",
    "cacheHit",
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
  assert.equal(rows.length, 15);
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
  assert.deepEqual(Object.keys(schemas.KnownFact.properties).sort(), [
    "factId",
    "question",
    "reply",
  ]);
  const fields = internal.facts.items.properties;
  for (const name of Object.keys(schemas.KnownFact.properties))
    assert.deepEqual(
      deref.components.schemas.KnownFact.properties[name],
      fields[name],
    );
  assert.deepEqual(schemas.Question.properties.question, fields.question);
  assert.deepEqual(
    schemas.FinalAnswer.properties.evidenceIds.items,
    fields.factId,
  );
  assert.deepEqual(
    schemas.FinalAnswer.properties.answerId,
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
  assert(seen.has("question_answered"));
});

test("only the question operation accepts free text, with safe rejection paths", () => {
  const ask = api.paths["/games/{gameId}/questions"].post;
  assert.equal(ask.operationId, "askQuestion");
  assert(!api.paths["/games/{gameId}/investigations"]);
  assert.deepEqual(Object.keys(schemas.Question.properties), ["question"]);
  assert.deepEqual(ask.responses["422"], {
    $ref: "#/components/responses/QuestionRejected",
  });
  assert.deepEqual(ask.responses["503"], {
    $ref: "#/components/responses/QuestionUnavailable",
  });
  for (const [status, expected] of Object.entries({
    422: ["QUESTION_REJECTED", "QUESTION_UNRESOLVED"],
    503: ["UNAVAILABLE", "QUESTION_UNAVAILABLE"],
  })) {
    const s =
      api.components.responses[ask.responses[status].$ref.split("/").pop()]
        .content["application/json"].schema;
    assert.deepEqual(s.properties.code.enum, expected);
    assert.deepEqual(Object.keys(s.properties).sort(), ["code", "traceId"]);
  }
  assert.equal(
    api.paths["/games/{gameId}/submissions"].post.responses["422"].$ref,
    "#/components/responses/E422",
  );
});

test("private fact reference, turn budget and own-only response projection", () => {
  const p = examples.Playing,
    source = json("tests/fixtures/case.json");
  const record = p.self.history[0];
  const fact = source.facts.find((f) => f.factId === record.factId);
  assert(fact.aliases.includes(examples.Question.question));
  assert.deepEqual(record, {
    factId: fact.factId,
    question: fact.question,
    reply: fact.reply,
  });
  assert.equal(p.self.history.length, examples.Result.A.questionCount);
  assert(
    examples.Submission.evidenceIds.every((id) =>
      p.self.history.some((r) => r.factId === id),
    ),
  );
  assert.deepEqual(examples.Result.solution, source.solution);
  for (const prop of [
    "remainingTurns",
    "usedTurns",
    "questionCount",
    "stage",
    "history",
    "lastQuestion",
    "grade",
    "factId",
    "reply",
    "cacheHit",
    "revision",
  ])
    reject(validators.State, { ...p, opponent: { ...p.opponent, [prop]: 1 } });
  reject(
    validators.State,
    { ...p, opponent: { ...p.opponent, remainingTurns: 9 } },
    { ...p, self: { ...p.self, history: [record, record] } },
    { ...p, self: { ...p.self, history: [{ ...record, reply: "UNKNOWN" }] } },
  );
  for (const prop of [
    "aliases",
    "type",
    "cacheKey",
    "rawInput",
    "confidence",
    "provider",
    "solution",
    "keyFactIds",
    "x",
    "y",
  ]) {
    reject(validators.KnownFact, { ...record, [prop]: "private" });
  }
  const event = { ...examples.Event, name: "question_answered", usedTurns: 1 };
  delete event.mode;
  check(analytic, event);
  for (const prop of [
    "question",
    "normalizedText",
    "reply",
    "factId",
    "hash",
    "model",
    "prompt",
  ])
    reject(analytic, { ...event, [prop]: "private" });
  reject(
    analytic,
    { ...event, name: "clue_opened" },
    { ...event, usedTurns: 0 },
    { ...event, usedTurns: 10 },
  );
});

test("owner-approved outcomes cover joint first and failure without a winner", () => {
  const vectors = json("tests/fixtures/verdict-vectors.json");
  const expected = {
    "owner-example": "A",
    "two-questions-submit": "A",
    "equal-turns-different-grades": "SHARED_FIRST",
    "equal-turns-different-times": "SHARED_FIRST",
    "same-ms": "SHARED_FIRST",
    "early-wrong-late-success": "B",
    "both-wrong": "NONE",
    "gave-up-then-success": "B",
    "gave-up-and-wrong": "NONE",
    "left-then-wrong": "NONE",
    "disconnected-then-success": "B",
    "both-left": "NONE",
    "submitted-then-disconnected": "A",
    "both-gave-up": "NONE",
    "wrong-and-disconnected": "NONE",
  };
  assert.deepEqual(
    Object.fromEntries(vectors.map((v) => [v.scenario, v.winner])),
    expected,
  );
  const byName = Object.fromEntries(vectors.map((v) => [v.scenario, v]));
  const equal = byName["equal-turns-different-grades"];
  assert.equal(equal.A.usedTurns, equal.B.usedTurns);
  assert(equal.A.elapsedMs > equal.B.elapsedMs);
  assert.deepEqual([equal.A.grade, equal.B.grade], ["CORRECT", "PERFECT"]);
  const { A } = byName["two-questions-submit"];
  assert.deepEqual([A.questionCount, A.usedTurns], [2, 3]);
  assert.deepEqual(
    [byName["both-left"].A.usedTurns, byName["both-gave-up"].A.usedTurns],
    [9, 10],
  );
  reject(
    validators.Result,
    { ...examples.Result, winner: "DRAW" },
    { ...examples.Result, winner: "NONE" },
    { ...examples.Result, A: byName["both-gave-up"].A, winner: "A" },
    { ...examples.Result, B: byName["both-left"].B, winner: "B" },
    { ...examples.Result, B: byName["both-wrong"].B, winner: "SHARED_FIRST" },
    { ...examples.Result, reason: "FORFEIT" },
  );
});

test("standing contract rejects mismatched counts, invented submissions and final-turn drift", () => {
  const validate = validators.Standing;
  for (let questionCount = 0; questionCount <= 9; questionCount++) {
    for (let usedTurns = 0; usedTurns <= 10; usedTurns++) {
      for (const grade of [
        "CORRECT",
        "WRONG",
        "PERFECT",
        "LEFT",
        "DISCONNECTED",
        "GAVE_UP",
      ]) {
        const submitted = ["CORRECT", "WRONG", "PERFECT"].includes(grade);
        const elapsedMs = submitted ? 123 : null;
        const expected = submitted
          ? questionCount >= (grade === "PERFECT" ? 2 : 1) &&
            usedTurns === questionCount + 1
          : grade === "GAVE_UP"
            ? questionCount === 9 && usedTurns === 10
            : usedTurns === questionCount;
        assert.equal(
          validate({ grade, questionCount, usedTurns, elapsedMs }),
          expected,
        );
        assert(
          !validate({
            grade,
            questionCount,
            usedTurns,
            elapsedMs: submitted ? null : 123,
          }),
        );
      }
    }
  }
});

test("ninth fact ends questions without completing either player", () => {
  const history = json("tests/fixtures/case.json").facts.map(
    ({ factId, question, reply }) => ({ factId, question, reply }),
  );
  for (let count = 0; count <= 10; count++) {
    for (const stage of ["INVESTIGATING", "FINAL_ONLY", "COMPLETED"]) {
      const self = { stage, history: history.slice(0, count) };
      assert.equal(
        validators.SelfProgress(self),
        stage === "INVESTIGATING"
          ? count < 9
          : stage === "FINAL_ONLY"
            ? count === 9
            : count >= 1 && count <= 9,
      );
    }
  }
  const p = examples.Playing;
  check(validators.State, {
    ...p,
    opponent: { connected: false, completed: true },
  });
  check(validators.State, { ...p, self: { ...p.self, stage: "COMPLETED" } });
  reject(
    validators.State,
    { ...p, opponent: { connected: true, submitted: false } },
    { ...p, self: { ...p.self, grade: "WRONG" } },
    {
      ...p,
      self: { ...p.self, stage: "COMPLETED" },
      opponent: { ...p.opponent, completed: true },
    },
  );
});

test("nine personal questions, no game clock or deadline result, explicit degraded mode", () => {
  const p = examples.Playing;
  check(validators.Playing, { ...p, questionMode: "LOCAL_ONLY" });
  reject(
    validators.Playing,
    { ...p, questionMode: "PAID" },
    { ...p, deadlineMs: 180000 },
  );
  check(validators.Standing, { ...examples.Result.A, elapsedMs: 86400001 });
  reject(validators.Result, { ...examples.Result, reason: "TIMEOUT" });
  assert(!("deadlineMs" in schemas.Playing.properties));
  assert.equal(schemas.SelfProgress.properties.history.maxItems, 9);
  assert.deepEqual(Object.keys(schemas.SelfProgress.properties).sort(), [
    "history",
    "stage",
  ]);
  assert.deepEqual(
    operations
      .filter(
        (op) =>
          op.responses["503"]?.$ref ===
          "#/components/responses/StartUnavailable",
      )
      .map((op) => op.operationId)
      .sort(),
    ["acceptRematch", "enqueue", "startRoom"],
  );
  const code =
    api.components.responses.StartUnavailable.content["application/json"].schema
      .properties.code.enum;
  assert(code.includes("MATCH_START_PAUSED"));
});

test("internal classification DTOs have no answer, raw history, identity or authority", () => {
  const spec = json(path + "classifier.schema.json");
  const validate = compiler().compile(spec);
  const [request, response] = spec.oneOf.map((shape) => engine.compile(shape));
  const choices = {
    opt_1: "촬영 날짜 확인",
    opt_2: "전송 날짜 확인",
    other: "등록된 의미와 일치하지 않음",
  };
  const input = { sanitizedQuestion: "사진 촬영일이 오늘인가요?", choices };
  const output = { choice: "opt_1", confidence: 0.92 };
  for (const value of [input, output, { choice: "other", confidence: 0.23 }])
    check(validate, value);
  assert(
    request(input) && !request(output) && response(output) && !response(input),
  );
  for (const name of [
    "rawInput",
    "question",
    "guest",
    "gameId",
    "caseId",
    "solution",
    "aliases",
    "type",
    "factId",
    "reply",
    "history",
    "keyFactIds",
    "grade",
    "winner",
    "remainingTurns",
  ]) {
    reject(
      validate,
      { ...input, [name]: "internal" },
      { ...output, [name]: "internal" },
    );
  }
  reject(
    validate,
    { ...input, choices: { opt_1: "촬영 시점" } },
    { ...input, choices: { other: choices.other } },
    { ...input, choices: { ...choices, "fact-9051": "private" } },
    { ...input, sanitizedQuestion: " " },
    { choice: "YES", confidence: 0.95 },
    { choice: "opt_1", confidence: 1.1 },
  );
  assert.deepEqual(
    spec.oneOf[0].properties.sanitizedQuestion,
    schemas.Question.properties.question,
  );
});

test("checked-in result rows agree on success, equal turns and ordering", () => {
  // Assertions over the published examples only. No scoring or request handler.
  const success = ["CORRECT", "PERFECT"];
  for (const { scenario, A, B, winner } of json(
    "tests/fixtures/verdict-vectors.json",
  )) {
    if (winner === "NONE") {
      assert(
        !success.includes(A.grade) && !success.includes(B.grade),
        scenario,
      );
    } else if (winner === "SHARED_FIRST") {
      assert(success.includes(A.grade) && success.includes(B.grade), scenario);
      assert.equal(A.usedTurns, B.usedTurns, scenario);
    } else {
      const [first, second] = winner === "A" ? [A, B] : [B, A];
      assert(success.includes(first.grade), scenario);
      if (success.includes(second.grade))
        assert(first.usedTurns < second.usedTurns, scenario);
    }
  }
});

test("question, private case and public history agree on the reserved final turn", () => {
  const budget = schemas.PublicCase.properties.maxTurns.const;
  const history = schemas.SelfProgress.properties.history;
  const source = json(path + "case.schema.json").properties;
  const step = json(path + "analytics.schema.json").oneOf.find((s) =>
    s.properties.name.enum.includes("question_answered"),
  );
  assert.equal(source.maxTurns.const, budget);
  assert.equal(source.facts.minItems, budget - 1);
  assert.equal(history.maxItems, budget - 1);
  assert.equal(step.properties.usedTurns.maximum, budget - 1);
  assert.equal(schemas.Standing.properties.questionCount.maximum, budget - 1);
  assert.equal(schemas.Standing.properties.usedTurns.maximum, budget);
  const rules = read("docs/product/GAME_RULES.md");
  const state = read("docs/architecture/STATE.md");
  const erd = read("docs/architecture/ERD.md");
  for (const grade of schemas.Standing.properties.grade.enum)
    assert(rules.includes(grade), grade);
  for (const stage of schemas.SelfProgress.properties.stage.enum) {
    assert(state.includes(stage), stage);
    assert(protocol.includes(stage), stage);
  }
  for (const winner of ["SHARED_FIRST", "NONE"]) {
    for (const doc of [rules, protocol, erd])
      assert(doc.includes(winner), winner);
  }
});
