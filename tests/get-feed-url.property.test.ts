import fc from "fast-check"
import { afterEach, describe, expect, test } from "vitest"

import { getFeedURL } from "../src/popup"

const feedTypes = ["application/rss+xml", "application/atom+xml"]

// type 属性は RSS / Atom / それ以外 / 無し のいずれか。HTML では type 属性の値は
// 大文字小文字を区別せずに照合されるため、大文字の変種はここでは生成しない。
const linkSpec = fc.record({
  type: fc.option(
    fc.constantFrom(
      ...feedTypes,
      "application/feed+json",
      "application/json",
      "text/html",
      "text/css",
      ""
    ),
    { nil: undefined }
  ),
  href: fc.webUrl({ withQueryParameters: true, withFragments: true })
})

afterEach(() => {
  document.head.replaceChildren()
})

describe("getFeedURL（プロパティ）", () => {
  test("文書順で最初の RSS / Atom の link の href を返し、無ければ null を返す", () => {
    fc.assert(
      fc.property(fc.array(linkSpec, { maxLength: 8 }), (specs) => {
        const links = specs.map(({ type, href }) => {
          const link = document.createElement("link")
          link.rel = "alternate"
          if (type !== undefined) link.setAttribute("type", type)
          link.setAttribute("href", href)
          return link
        })
        document.head.replaceChildren(...links)

        const firstFeed = links.find((link) =>
          feedTypes.includes(link.getAttribute("type") ?? "")
        )
        expect(getFeedURL()).toBe(firstFeed ? firstFeed.href : null)
      }),
      { numRuns: 64 }
    )
  })
})
