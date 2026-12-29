import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/config/prisma";

describe("Backend Foundation Health Check", () => {
  const app = createApp();

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("GET /api/health returns 200 and verifies live PostgreSQL connectivity", async () => {
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.service).toBe("dilg-aid-backend");
    expect(response.body.data.database).toBe("connected");
  });

  it("GET /api/unknown-route returns 404 JSON error payload", async () => {
    const response = await request(app).get("/api/nonexistent-endpoint");

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe("ENDPOINT_NOT_FOUND");
  });
});
