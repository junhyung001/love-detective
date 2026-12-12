import Ajv from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { readFileSync } from "node:fs";
import { parse } from "yaml";

export const read = (path) => readFileSync(path, "utf8");
export const json = (path) => JSON.parse(read(path));
export const yaml = (path) => parse(read(path));
export const compiler = () =>
  addFormats(new Ajv({ strict: true, allErrors: true, validateFormats: true }));
export function check(validate, value) {
  if (!validate(value)) {
    const problem = validate.errors[0];
    throw Error(`${problem.instancePath || "/"}: ${problem.message}`);
  }
}
