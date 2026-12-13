const request = require("supertest");
const { app } = require("../src/server");

describe("Auth Routes", () => {
  const testWallet = "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266";

  describe("GET /auth/nonce/:wallet", () => {
    it("should return a nonce for a valid wallet", async () => {
      const res = await request(app).get(`/auth/nonce/${testWallet}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("nonce");
      expect(res.body).toHaveProperty("message");
      expect(res.body.nonce).toHaveLength(32);
    });

    it("should reject invalid wallet address", async () => {
      const res = await request(app).get("/auth/nonce/invalid-address");
      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });
  });

  describe("POST /auth/login", () => {
    it("should reject login without signature", async () => {
      const res = await request(app)
        .post("/auth/login")
        .send({ walletAddress: testWallet });
      expect(res.status).toBe(400);
    });

    it("should reject login with invalid wallet address", async () => {
      const res = await request(app)
        .post("/auth/login")
        .send({ walletAddress: "not-a-wallet", signature: "0xsig" });
      expect(res.status).toBe(400);
    });

    it("should reject login with wrong signature", async () => {
      await request(app).get(`/auth/nonce/${testWallet}`);
      const res = await request(app)
        .post("/auth/login")
        .send({ walletAddress: testWallet, signature: "0xinvalidsignature" });
      expect(res.status).toBe(401);
    });
  });

  describe("POST /auth/verify", () => {
    it("should return invalid for bad token", async () => {
      const res = await request(app)
        .post("/auth/verify")
        .send({ token: "bad.token.here" });
      expect(res.status).toBe(200);
      expect(res.body.valid).toBe(false);
    });

    it("should require token field", async () => {
      const res = await request(app).post("/auth/verify").send({});
      expect(res.status).toBe(400);
    });
  });
});
