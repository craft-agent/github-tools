import { expect, test } from "bun:test"
import { ToolError } from "./errors"
import { refuseTooManyOperators } from "./search"

test.each([
  "crash",
  "a OR b OR c OR d OR e OR f",
  "(a OR b) AND (c OR d) NOT e",
  "a or b or c or d or e or f or g",
  "ORDER ANDROID NOTE OR1 a OR b",
])("takes %s", (words) => {
  expect(() => refuseTooManyOperators(words)).not.toThrow()
})

test.each([
  "a OR b OR c OR d OR e OR f OR g",
  "(a OR b) AND (c OR d) AND (e OR f) NOT g",
  '"a OR b" OR c OR d OR e OR f OR g',
])("refuses %s", (words) => {
  expect(() => refuseTooManyOperators(words)).toThrow(ToolError)
  expect(() => refuseTooManyOperators(words)).toThrow("query has more than 5 AND, OR and NOT")
})
