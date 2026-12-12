import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

function Harness() {
  return (
    <main>
      <p lang="en">LOVE DETECTIVE / DEV</p>
      <h1>바람탐정</h1>
      <p>프론트엔드 실행 확인용 화면입니다.</p>
      <p>게임과 서버 연동은 개발 예정입니다.</p>
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");
createRoot(root).render(
  <StrictMode>
    <Harness />
  </StrictMode>,
);
