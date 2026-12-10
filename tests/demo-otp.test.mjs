import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";

async function startLocalBuild(t) {
  Object.assign(process.env, {
    NODE_ENV: "production",
    VERCEL: "1",
    KURAL_DUMMY_AUTH: "true",
    AUTH_SECRET: "",
    JWT_SECRET: "",
    NEXTAUTH_SECRET: "",
    DATABASE_URL: "postgresql://test@127.0.0.1:1/unavailable",
    NEXT_TELEMETRY_DISABLED: "1",
  });
  const { default: next } = await import("next");
  const app = next({ dev: false, hostname: "127.0.0.1" });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await app.close();
  });

  return `http://127.0.0.1:${server.address().port}`;
}

test("hosted demo OTP", async (t) => {
  const deployment = process.env.KURAL_DEMO_TEST_ORIGIN;
  const origin = deployment ? new URL(deployment).origin : await startLocalBuild(t);
  const auth = `${origin}/api/auth`;
  const post = (route, body) => fetch(`${auth}/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(body),
  });
  const session = await fetch(`${auth}/session`);
  assert.equal(session.status, 401, `Expected a signed-out session at ${origin}`);
  const { demoCredentials, user } = await session.json();
  assert.equal(user, null);
  assert.deepEqual(demoCredentials, { mobileNumber: "9000000000", otp: "123456" });
  const { mobileNumber, otp } = demoCredentials;

  for (const intent of ["signin", "signup"]) {
    await t.test(`${intent} opens the sample reader and survives a reload`, async () => {
      const fields = { mobileNumber, preferredLanguage: "en" };
      if (intent === "signup") fields.name = "pkd";
      const request = await post("request-otp", { ...fields, purpose: intent === "signup" ? "signup" : "LOGIN" });
      assert.equal(request.status, 200);
      assert.equal((await request.json()).dummy, true);

      const verified = await post("verify-otp", { ...fields, intent, otp });
      assert.equal(verified.status, 200, `Demo ${intent} verification returned ${verified.status} on ${origin}`);
      const { dummy, user: reader } = await verified.json();
      assert.equal(dummy, true);
      assert.equal(reader.email, "reader@demo.invalid");
      assert.equal(reader.role, "user");
      const cookies = verified.headers.getSetCookie().map((value) => value.split(";")[0]);
      const restored = await fetch(`${auth}/session`, { headers: { Cookie: cookies.join("; ") } });
      assert.equal(restored.status, 200);
      assert.deepEqual((await restored.json()).user, reader);
    });
  }

  // Only the isolated build receives requests for other numbers or password resets.
  await t.test("rejects other numbers, password resets and incorrect codes", { skip: Boolean(deployment) }, async () => {
    for (const fields of [{ mobileNumber: "9000000001" }, { mobileNumber, purpose: "PASSWORD_RESET" }]) {
      assert.equal((await post("request-otp", fields)).status, 400);
      const denied = await post("verify-otp", { ...fields, otp });
      assert.equal(denied.status, 401);
      assert.equal(denied.headers.has("set-cookie"), false);
    }
    const incorrect = await post("verify-otp", { mobileNumber, intent: "signup", otp: "000000" });
    assert.equal(incorrect.status, 401);
    assert.equal(incorrect.headers.has("set-cookie"), false);
  });
});
