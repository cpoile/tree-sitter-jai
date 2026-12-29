-- From the repository root, build the parser and run these tests with Neovim:
-- tree-sitter build -o jai.so
-- nvim --clean --headless -l test/textobjects.lua ./jai.so
local ts = vim.treesitter
ts.language.add('jai', { path = assert(arg[1], 'expected path to compiled parser') })
local query = ts.query.parse('jai', table.concat(vim.fn.readfile('queries/textobjects.scm'), '\n'))

-- Textobjects span the first through last node of a capture in each match.
local function check(source, expected)
  local parser = ts.get_string_parser(source, 'jai')
  local root = parser:parse()[1]:root()
  assert(not root:has_error(), source)
  local actual = {}
  for name in pairs(expected) do actual[name] = {} end
  for _, match in query:iter_matches(root, source, 0, -1, { all = true }) do
    for id, nodes in pairs(match) do
      local ranges = actual[query.captures[id]]
      if ranges then
        local _, _, first = nodes[1]:start()
        local _, _, last = nodes[#nodes]:end_()
        table.insert(ranges, source:sub(first + 1, last))
      end
    end
  end
  assert(vim.deep_equal(actual, expected), source .. '\nExpected ' .. vim.inspect(expected)
    .. '\nGot ' .. vim.inspect(actual))
end

check('f :: (a: int, b: int, c: int) {}', {
  ['parameter.inner'] = { 'a: int', 'b: int', 'c: int' },
  ['parameter.outer'] = { 'a: int,', ', b: int', ', c: int' },
})
check('foo(a, b, c = 1);', {
  ['parameter.inner'] = { 'a', 'b', 'c = 1' },
  ['parameter.outer'] = { 'a,', ', b', ', c = 1' },
})
check('foo(,,a, b); foo(c,,d);', { ['parameter.inner'] = { 'a', 'b', 'c', 'd' } })
check('foo(only);', { ['parameter.outer'] = { 'only' } })
check('foo(a, /* note */ b, // line\n c);', {
  ['parameter.inner'] = { 'a', 'b', 'c' },
  ['comment.inner'] = { '/* note */', '// line' },
  ['comment.outer'] = { '/* note */', '// line' },
})
check('x, y = get_pair();', {
  ['assignment.lhs'] = { 'x', 'y' },
  ['assignment.rhs'] = { 'get_pair()' },
  ['assignment.inner'] = { 'get_pair()' },
})
check('a, b = b, a;', {
  ['assignment.lhs'] = { 'a', 'b' },
  ['assignment.rhs'] = { 'b', 'a' },
})
check('obj.field = /* note */ a; xs[i] += b;', {
  ['assignment.lhs'] = { 'obj.field', 'xs[i]' },
  ['assignment.inner'] = { 'a', 'b' },
})
check('return,invoker /* note */;', { ['return.inner'] = {} })
check('return /* note */ a; return b /* note */;', { ['return.inner'] = { 'a', 'b' } })
check('return,invoker;', { ['return.inner'] = {} })
check('return,macro_constant user;', { ['return.inner'] = { 'user' } })
check('return,invoker false, {};', { ['return.inner'] = { 'false, {}' } })
check('return a; return a, b, c;', { ['return.inner'] = { 'a', 'a, b, c' } })
