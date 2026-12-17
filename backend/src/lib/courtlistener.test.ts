import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyCourtlistenerCitations } from "./courtlistener";
import type { Db } from "./supabase";

// The bulk index finds nothing, so each parsed citation comes back as a
// not_found row labelled with its normalized parts.
function emptyIndexDb() {
    const lookups: Record<string, unknown>[] = [];
    const db = {
        from: () => {
            const filter: Record<string, unknown> = {};
            const query = {
                select: () => query,
                eq: (column: string, value: unknown) => {
                    filter[column] = value;
                    return query;
                },
                limit: async () => {
                    lookups.push({ ...filter });
                    return { data: [], error: null };
                },
            };
            return query;
        },
    } as unknown as Db;
    return { db, lookups };
}

describe("verifyCourtlistenerCitations", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it("drops oversized entries before parsing", async () => {
        const huge = `1 a${" ".repeat(1_000_000)}x`;
        const started = Date.now();
        const result = await verifyCourtlistenerCitations({
            citations: Array.from({ length: 250 }, () => huge),
        });
        expect(result).toEqual({
            error: "Provide at least one citation or case name.",
        });
        expect(Date.now() - started).toBeLessThan(2000);
    });

    it("parses reporter citations to the same parts, linearly", async () => {
        vi.stubEnv("COURTLISTENER_BULK_DATA_ENABLED", "true");
        const { db, lookups } = emptyIndexDb();
        const started = Date.now();
        const result = await verifyCourtlistenerCitations({
            db,
            citations: [
                "467 U.S. 837",
                "123  F.\tSupp.\n2d   456",
                `1 a${" ".repeat(290)}x`,
            ],
        });
        expect(Date.now() - started).toBeLessThan(2000);
        expect(lookups).toEqual([
            { volume: "467", reporter: "U.S.", page: "837" },
            { volume: "123", reporter: "F. Supp. 2d", page: "456" },
        ]);
        expect(
            "results" in result
                ? result.results.map((row) => [row.citation, row.status])
                : result,
        ).toEqual([
            ["467 U.S. 837", "not_found"],
            ["123 F. Supp. 2d 456", "not_found"],
            [`1 a${" ".repeat(290)}x`, "invalid"],
        ]);
    });
});
