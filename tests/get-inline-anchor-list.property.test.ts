import fc from "fast-check"
import type { Window as HappyDOMWindow } from "happy-dom"
import { afterAll, describe, expect, test } from "vitest"

import { getInlineAnchorList } from "../src/contents/hatena-bookmark-count"

// セレクタ文字列そのものの正しさは get-inline-anchor-list.test.ts の例示テストが担保する。
// ここでは「URL の分岐」と「返す要素集合・insertPosition」の対応関係を確かめる。
const sites = [
  {
    prefix: "https://feedly.com/i/",
    selector: "a.EntryTitleLink",
    insertPosition: "beforebegin"
  },
  {
    prefix: "https://connpass.com/",
    selector: ".event_title > a",
    insertPosition: "beforebegin"
  },
  {
    prefix: "https://www.google.com/",
    selector: '#rso div[data-snhf="0"] a',
    insertPosition: "afterend"
  },
  {
    prefix: "https://gacco.org/course/",
    selector: "a.c-card",
    insertPosition: "beforebegin"
  }
] as const

const numRuns = 64

// happy-dom ではオリジンをまたいだ history.replaceState が SecurityError になるため、
// 既存テストと同じく happy-dom の setURL で現在ページの URL を差し替える。
const { happyDOM } = window as unknown as HappyDOMWindow

afterAll(() => {
  document.body.replaceChildren()
  happyDOM.setURL("http://localhost:3000/")
})

// 4 サイトのセレクタに一致しうる部品（タグ・class・id・data-snhf）を混ぜた要素の木。
// 同じ語彙を全サイトで共有するので、別サイトのセレクタの一致集合を返す誤りも検出できる。
type NodeSpec = {
  tag: string
  className?: string
  id?: string
  snhf?: string
  children: NodeSpec[]
}

// 木の深さは最大 3 段に固定する（再帰の深さを明示しないと生成がスタックを使い切る）。
function nodeOfDepth(depth: number): fc.Arbitrary<NodeSpec> {
  return fc.record(
    {
      tag: fc.constantFrom("a", "div", "p", "span"),
      className: fc.constantFrom(
        "EntryTitleLink",
        "event_title",
        "c-card",
        "other"
      ),
      id: fc.constant("rso"),
      snhf: fc.constantFrom("0", "1"),
      children:
        depth <= 1
          ? fc.constant([])
          : fc.array(nodeOfDepth(depth - 1), { maxLength: 3 })
    },
    { requiredKeys: ["tag", "children"] }
  )
}

function build({ tag, className, id, snhf, children }: NodeSpec): Element {
  const element = document.createElement(tag)
  if (className !== undefined) element.className = className
  if (id !== undefined) element.id = id
  if (snhf !== undefined) element.setAttribute("data-snhf", snhf)
  if (tag === "a") element.setAttribute("href", "https://example.com/")
  element.append(...children.map(build))
  return element
}

// '#rso div[data-snhf="0"] a' は 3 段の組み合わせが要るため、木をランダムに作るだけでは
// ほとんど一致しない。#rso の div を頂点に置き、その子に div[data-snhf] を置く木も混ぜて、
// Google の一致が十分に出るようにする（data-snhf="1" も混ぜ、一致しない側も残す）。
const snhfBlock = fc
  .tuple(fc.constantFrom("0", "1"), fc.array(nodeOfDepth(1), { maxLength: 3 }))
  .map(([snhf, children]): NodeSpec => ({ tag: "div", snhf, children }))

const rsoContainer = fc
  .array(fc.oneof(nodeOfDepth(2), snhfBlock), { maxLength: 4 })
  .map((children): NodeSpec => ({ tag: "div", id: "rso", children }))

const body = fc.array(fc.oneof(nodeOfDepth(3), rsoContainer), {
  maxLength: 6
})

// prefix の後ろに付けるパス・クエリ・フラグメント。パスは "." / ".." を含まない英数字だけに
// して、URL の正規化で prefix から外れないようにする。
const suffix = fc
  .tuple(
    fc.array(fc.stringMatching(/^[a-z0-9-]{1,8}$/), { maxLength: 3 }),
    fc.option(fc.webQueryParameters(), { nil: undefined }),
    fc.option(fc.webFragments(), { nil: undefined })
  )
  .map(
    ([segments, query, fragment]) =>
      segments.join("/") +
      (query === undefined ? "" : `?${query}`) +
      (fragment === undefined ? "" : `#${fragment}`)
  )

// 対象サイトに似ているが prefix に当てはまらない URL と、任意の Web URL。
const nonTargetUrl = fc
  .oneof(
    fc.constantFrom(
      "https://feedly.com/",
      "https://feedly.com/about",
      "https://feedly.com/i",
      "http://feedly.com/i/latest",
      "http://connpass.com/explore/",
      "https://google.com/search?q=feedly",
      "https://www.google.co.jp/search?q=feedly",
      "https://gacco.org/",
      "https://gacco.org/courses/",
      "https://example.com/"
    ),
    fc.webUrl({ withQueryParameters: true, withFragments: true })
  )
  .filter((url) => {
    const { href } = new URL(url)
    return !sites.some(({ prefix }) => href.startsWith(prefix))
  })

describe("getInlineAnchorList（プロパティ）", () => {
  test("対象サイトではそのサイトのセレクタの一致集合を、サイトの insertPosition 付きで返す", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...sites),
        suffix,
        body,
        async (site, path, nodes) => {
          happyDOM.setURL(site.prefix + path)
          document.body.replaceChildren(...nodes.map(build))
          const expected = Array.from(
            document.querySelectorAll(site.selector)
          ).map((element) => ({
            element,
            insertPosition: site.insertPosition
          }))

          // 一致が無ければ expected は [] なので、「空配列を返す」性質も同時に確かめる。
          expect(await getInlineAnchorList()).toEqual(expected)
        }
      ),
      { numRuns }
    )
  })

  test("対象サイトの prefix に当てはまらない URL では null を返す", async () => {
    await fc.assert(
      fc.asyncProperty(nonTargetUrl, body, async (url, nodes) => {
        happyDOM.setURL(url)
        document.body.replaceChildren(...nodes.map(build))

        expect(await getInlineAnchorList()).toBeNull()
      }),
      { numRuns }
    )
  })
})
