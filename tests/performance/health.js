import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 2,
  iterations: 10,
  maxRedirects: 0,
  thresholds: { checks: ["rate==1"], http_req_failed: ["rate==0"] },
};
export default function () {
  const response = http.get("http://127.0.0.1:18080/actuator/health");
  check(response, {
    "local Spring is UP": (r) => r.status === 200 && r.json("status") === "UP",
  });
  sleep(0.2);
}
