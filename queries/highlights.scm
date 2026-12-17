[(comment) (block_comment)] @comment
(note) @attribute
[(string) (heredoc_body)] @string
[(integer) (float)] @number
(boolean) @boolean
(null) @constant.builtin
[(compiler_directive) "#string"] @keyword.directive
(keyword) @keyword
["if" "else" "while" "for" "case" "return" "defer" "push_context" "using"
 "struct" "union" "enum" "enum_flags" "cast" "inline" "no_inline" "operator"
 "scope" "invoker" "macro_constant" "defer_pop" "only" "except" "map"] @keyword

(procedure_declaration name: (identifier) @function)
(call_expression function: (identifier) @function.call)
(call_expression function: (member_expression member: (identifier) @function.method.call))
(struct_declaration name: (identifier) @type)
(enum_declaration name: (identifier) @type)
(const_declaration name: (identifier) @constant)
(variable_declaration name: (identifier) @variable)
(named_parameters (variable_declaration name: (identifier) @variable.parameter))
(types (identifier) @type)
(parameterized_type (identifier) @type)
(polymorphic_type (identifier) @type)
(struct_literal type: (identifier) @type)
(array_literal type: (identifier) @type)
(field_initializer name: (identifier) @variable.member)
(tagged_union_binding tag: (member_expression (identifier) @constant))
(postfix_dereference) @operator
["+" "-" "*" "/" "%" "=" "==" "!=" "<" ">" "<=" ">=" "!" "&&" "||"
 "&" "|" "^" "~" "<<" ">>" "->" "=>" ".." "+=" "-=" "*=" "/="] @operator
["(" ")" "[" "]" "{" "}"] @punctuation.bracket
["," ";" ":" "."] @punctuation.delimiter
