import fc from "fast-check"
import { describe, expect, test } from "vitest"

import { removeQueryParams } from "../src/contents/hatena-bookmark-count"

// 他言語の PBT と揃えて 1 性質あたり 64 ケースに絞る。
const numRuns = 64

// クエリ文字列・フラグメントの有無もランダムにした http(s) の URL。
const anyWebUrl = fc.webUrl({ withQueryParameters: true, withFragments: true })

describe("removeQueryParams（プロパティ）", () => {
  test("結果は origin と pathname をつないだものと等しい", () => {
    fc.assert(
      fc.property(anyWebUrl, (url) => {
        const parsed = new URL(url)
        expect(removeQueryParams(url)).toBe(
          `${parsed.origin}${parsed.pathname}`
        )
      }),
      { numRuns }
    )
  })

  test("結果を parse し直すと search と hash が空で、origin と pathname は保たれる", () => {
    fc.assert(
      fc.property(anyWebUrl, (url) => {
        const original = new URL(url)
        const reparsed = new URL(removeQueryParams(url))
        expect(reparsed.search).toBe("")
        expect(reparsed.hash).toBe("")
        expect(reparsed.origin).toBe(original.origin)
        expect(reparsed.pathname).toBe(original.pathname)
      }),
      { numRuns }
    )
  })

  test("冪等である", () => {
    fc.assert(
      fc.property(anyWebUrl, (url) => {
        const once = removeQueryParams(url)
        expect(removeQueryParams(once)).toBe(once)
      }),
      { numRuns }
    )
  })

  // 生の文字列のままだと "http://a.aa" が "http://a.aa/" になるなど、URL の正規化の分だけ
  // 変わるため、正規化済みの href（new URL(u).href）について「そのまま返る」ことを確かめる。
  test("クエリもフラグメントも無い正規化済みの URL はそのまま返す", () => {
    fc.assert(
      fc.property(fc.webUrl(), (url) => {
        const { href } = new URL(url)
        expect(removeQueryParams(href)).toBe(href)
      }),
      { numRuns }
    )
  })

  test("URL として解釈できない文字列は TypeError を投げる", () => {
    fc.assert(
      fc.property(
        fc.string().filter((s) => !URL.canParse(s)),
        (s) => {
          expect(() => removeQueryParams(s)).toThrow(TypeError)
        }
      ),
      { numRuns }
    )
  })
})
