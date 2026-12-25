import { expect, test } from "bun:test"
import { ToolError } from "./errors"
import { searchWords } from "./search"

test.each([undefined, "", "  "])("%p is no search words", (query) => {
  expect(searchWords(query)).toBeUndefined()
})

test.each([
  "crash",
  "a OR b OR c OR d OR e OR f",
  "(a OR b) AND (c OR d) NOT e",
  "a or b or c or d or e or f or g",
  "ORDER ANDROID NOTE OR1 a OR b",
])("takes %s, without the space around it", (words) => {
  expect(searchWords(` ${words} `)).toBe(words)
})

test.each([
  "a OR b OR c OR d OR e OR f OR g",
  "(a OR b) AND (c OR d) AND (e OR f) NOT g",
  '"a OR b" OR c OR d OR e OR f OR g',
])("refuses %s", (words) => {
  expect(() => searchWords(words)).toThrow(ToolError)
  expect(() => searchWords(words)).toThrow("query has more than 5 AND, OR and NOT")
})
