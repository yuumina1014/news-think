import { NextResponse } from "next/server";
import Parser from "rss-parser";

type Genre = "社会" | "経済" | "スポーツ" | "軽め" | "ランダム";

const GN_BASE = "https://news.google.com/rss";

function googleNewsSearch(q: string) {
  // q は日本語でもOK。ここでURLエンコードされる
  const params = new URLSearchParams({
    q,
    hl: "ja",
    gl: "JP",
    ceid: "JP:ja",
  });
  return `${GN_BASE}/search?${params.toString()}`;
}

const RSS_BY_GENRE: Record<Exclude<Genre, "ランダム">, string[]> = {
  社会: [
    `${GN_BASE}?hl=ja&gl=JP&ceid=JP:ja`,
    googleNewsSearch("社会"),
  ],
  経済: [googleNewsSearch("経済"), googleNewsSearch("株価")],
  スポーツ: [googleNewsSearch("スポーツ"), googleNewsSearch("サッカー")],
  軽め: [googleNewsSearch("グルメ"), googleNewsSearch("新商品")],
};

const parser = new Parser({ timeout: 10000 });

function pickOne<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function stripHtml(s: string) {
  return s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const genre = (searchParams.get("genre") ?? "ランダム") as Genre;

  const genres =
    genre === "ランダム"
      ? (Object.keys(RSS_BY_GENRE) as Exclude<Genre, "ランダム">[])
      : ([genre] as Exclude<Genre, "ランダム">[]);

  const chosenGenre = pickOne(genres);
  const feedUrl = pickOne(RSS_BY_GENRE[chosenGenre]);

  try {
    const feed = await parser.parseURL(feedUrl);

    const items = (feed.items ?? [])
      .filter((it) => it.title && it.link)
      .slice(0, 20)
      .map((it) => ({
        title: String(it.title),
        link: String(it.link),
        pubDate: it.pubDate ? String(it.pubDate) : null,
        source: feed.title ? String(feed.title) : null,
        summary: stripHtml(String(it.contentSnippet ?? it.content ?? "")).slice(0, 240),
        genre: chosenGenre,
      }));

    return NextResponse.json({ genre: chosenGenre, feedUrl, items });
  } catch (e: any) {
    // ここで絶対JSONを返す（HTMLを返さない）
    return NextResponse.json(
      {
        error: e?.message ?? "Failed to fetch RSS",
        genre: chosenGenre,
        feedUrl,
      },
      { status: 500 }
    );
  }
}
