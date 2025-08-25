import { type NextRequest, NextResponse } from "next/server"

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url")
  if (!url) return NextResponse.json({ error: "Missing url" }, { status: 400 })

  let target: URL
  try {
    target = new URL(url)
  } catch {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 })
  }
  if (target.protocol !== "http:" && target.protocol !== "https:")
    return NextResponse.json({ error: "Only http/https" }, { status: 400 })

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8000)

  try {
    const resp = await fetch(target.toString(), {
      redirect: "follow",
      signal: controller.signal,
      // 1 số site chặn UA lạ; dùng UA trình duyệt chung
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123 Safari/537.36",
      },
    })

    const ct = resp.headers.get("content-type") || ""
    const raw = await resp.text()
    clearTimeout(timeout)

    let content = raw.trim()
    if (ct.includes("html")) {
      // Lọc phần body, bỏ script/style, bỏ tag → lấy text gọn
      const bodyMatch = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
      const body = bodyMatch ? bodyMatch[1] : raw
      content = body
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim()
    }

    return NextResponse.json({ content })
  } catch (e: any) {
    clearTimeout(timeout)
    const message = e?.name === "AbortError" ? "Upstream timeout" : "Fetch failed"
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
