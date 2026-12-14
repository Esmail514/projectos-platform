const test = require("node:test");
const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { rankPosts } = require("../src/lib/intelligence");
const { readSheet } = require("../src/lib/sheets");

const post = (i, topic, clicks = 10, impressions = 100) => ({
  topic,
  externalId: String(i),
  body: "Post " + i,
  publishedAt: new Date(Date.UTC(2025, 0, i + 1, 9)),
  metrics: [{ hours: 24, clicks, impressions, saves: topic === "B" ? 25 : 1, shares: 0 }],
});
test("Sparse topics, incomplete windows and zero impressions cannot rank", () => {
  const posts = [post(0, "A"), post(1, "A"), post(2, "A", 90, 0)];
  assert.deepEqual(rankPosts(posts, "clicks", 24).ranking, []);
  assert.equal(rankPosts(posts, "clicks", 168).count, 0);
});
test("Changing goal changes the highest-ranked topic", () => {
  const posts = Array.from({ length: 6 }, (_, i) => (i < 3 ? post(i, "A") : post(i, "B", 1)));
  assert.equal(rankPosts(posts, "clicks", 24).ranking[0].topic, "A");
  assert.equal(rankPosts(posts, "saves", 24).ranking[0].topic, "B");
  assert.equal(rankPosts(posts, "shares", 24).bestHourUTC.hour, 9);
});
test("Holdout uses earlier posts for selection even when the ranking reverses", () => {
  const posts = Array.from({ length: 20 }, (_, i) =>
    i < 8 ? post(i, "A", 10) : i < 16 ? post(i, "B", 9) : i < 19 ? post(i, "A", 0) : post(i, "B", 100),
  );
  const study = rankPosts(posts.reverse(), "clicks", 24);
  assert.equal(study.ranking[0].topic, "B");
  assert.deepEqual(study.holdout, { topic: "A", n: 3, rate: 0, baseline: 0.25 });
});
const cols = [
  { name: "price", type: "number" },
  { name: "enabled", type: "boolean" },
];
const expected = [{ title: "تجربة", price: 12.5, enabled: false }];
test("CSV and JSON imports preserve Arabic and normalize typed cells", async () => {
  const csv = new File(["id,title,price,enabled\n1,تجربة,12.5,false"], "sample.csv");
  assert.deepEqual(await readSheet(csv, cols), expected);
  assert.deepEqual(await readSheet(new File([JSON.stringify(expected)], "sample.json"), cols), expected);
});
test("Excel import uses the header and excludes generated identifiers", async () => {
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet("Data").addRows([
    ["id", "title", "price", "enabled"],
    [1, "تجربة", 12.5, false],
  ]);
  const file = new File([await workbook.xlsx.writeBuffer()], "sample.xlsx");
  assert.deepEqual(await readSheet(file, cols), expected);
});
