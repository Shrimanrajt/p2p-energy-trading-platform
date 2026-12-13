const request = require("supertest");
const { app } = require("../src/server");

describe("Listings Routes", () => {
  describe("GET /listings", () => {
    it("should return listings array", async () => {
      const res = await request(app).get("/listings");
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("listings");
      expect(Array.isArray(res.body.listings)).toBe(true);
      expect(res.body).toHaveProperty("total");
    });

    it("should support sort parameter", async () => {
      const res = await request(app).get("/listings?sort=price_desc");
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("listings");
    });

    it("should support limit and offset", async () => {
      const res = await request(app).get("/listings?limit=5&offset=0");
      expect(res.status).toBe(200);
      expect(res.body.listings.length).toBeLessThanOrEqual(5);
    });
  });

  describe("GET /listings/price-suggestion", () => {
    it("should return price suggestion", async () => {
      const res = await request(app).get("/listings/price-suggestion");
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("suggestedPrice");
      expect(res.body).toHaveProperty("isPeak");
      expect(res.body).toHaveProperty("multiplier");
      expect(typeof res.body.suggestedPrice).toBe("number");
    });
  });

  describe("POST /listings (protected)", () => {
    it("should reject unauthenticated requests", async () => {
      const res = await request(app)
        .post("/listings")
        .send({ blockchainId: 1, amountKwh: 5, pricePerKwhMatic: 0.001, txHash: "0xabc" });
      expect(res.status).toBe(401);
    });
  });

  describe("DELETE /listings/:id (protected)", () => {
    it("should reject unauthenticated requests", async () => {
      const res = await request(app).delete("/listings/1");
      expect(res.status).toBe(401);
    });
  });

  describe("GET /listings/my (protected)", () => {
    it("should reject unauthenticated requests", async () => {
      const res = await request(app).get("/listings/my");
      expect(res.status).toBe(401);
    });
  });
});
