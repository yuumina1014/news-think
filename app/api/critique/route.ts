import OpenAI from "openai";
import { NextResponse } from "next/server";

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

function safeJsonParse(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    // JSON以外が混ざった時の保険：最初の { から最後の } を抜き出して再挑戦
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end !== -1 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {}
    }
    return null;
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const answer = String(body?.answer ?? "");

    if (!answer.trim()) {
      return NextResponse.json({ error: "answer is empty" }, { status: 400 });
    }
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: "OPENAI_API_KEY is missing" }, { status: 500 });
    }

    const res = await client.responses.create({
      model: "gpt-5",
      input: `あなたはクリティカルシンキングのコーチです。
次のユーザー回答を評価し、**必ずJSONだけ**を返してください（前後に文章を付けない）。

JSONスキーマ:
{
  "summary": "1行要約",
  "scores": { "logic": 0-10, "specificity": 0-10, "counter": 0-10 },
  "good": ["良い点1","良い点2","良い点3"],
  "gaps": ["飛躍/曖昧さ1","飛躍/曖昧さ2","飛躍/曖昧さ3"],
  "questions": ["追加質問1","追加質問2","追加質問3"],
  "next": "5分でできる次の一手"
}

採点基準:
- logic: 因果/相関の区別、前提の明示、結論の妥当性
- specificity: 具体例・数値・条件・比較軸の明確さ
- counter: 反対仮説、代替説明、反証の視点

【ユーザー回答】
${answer}`,
    });

    const text = res.output_text ?? "";
    const parsed = safeJsonParse(text);

    if (!parsed) {
      // 保険：JSON化できなかったらテキスト返す
      return NextResponse.json({ resultText: text, warning: "non_json" });
    }

    return NextResponse.json({ result: parsed });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "server error" }, { status: 500 });
  }
}