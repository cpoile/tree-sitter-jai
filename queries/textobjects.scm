; Textobject queries for Jai
; Follows the .inner / .outer capture convention used by nvim-treesitter-textobjects
; and evil-textobj-tree-sitter.

; ============================================================================
; Parameters & Call Arguments (@parameter.inner / @parameter.outer)
; ============================================================================
; Procedure definitions: foo :: (a: int, b: float)
(named_parameters
  (parameter) @parameter.inner)

(named_parameters
  ((parameter) . ","? @parameter.outer) @parameter.outer)

(named_parameters
  ("," . (parameter)) @parameter.outer)

; Function call arguments: foo(a, b, c = 1)
(assignment_parameters
  (_) @parameter.inner)

(assignment_parameters
  ((_) . ","? @parameter.outer) @parameter.outer)

(assignment_parameters
  ("," . (_)) @parameter.outer)

; ============================================================================
; Calls (@call.inner / @call.outer)
; ============================================================================
(call_expression) @call.outer

; Single-argument calls: foo(x)
(call_expression
  (assignment_parameters
    "("
    .
    (_) @call.inner
    .
    ")"))

; Multi-argument calls: foo(x, y, ...)
(call_expression
  (assignment_parameters
    "("
    .
    (_) @call.inner
    (_) @call.inner
    .
    ")"))

; ============================================================================
; Functions / Procedures (@function.inner / @function.outer)
; ============================================================================
(procedure_declaration) @function.outer

; Single-statement procedure body (avoid the curlys for "inner")
(procedure_declaration
  (block
    "{"
    .
    (_) @function.inner
    .
    "}"))

; Multi-statement procedure body (avoid the curlys for "inner")
(procedure_declaration
  (block
    "{"
    .
    (_) @function.inner
    (_) @function.inner
    .
    "}"))

; ============================================================================
; Classes / Structs / Enums (@class.inner / @class.outer)
; ============================================================================
[
  (struct_declaration)
  (enum_declaration)
] @class.outer

(struct_declaration
  (block) @class.inner)

(enum_declaration
  (block) @class.inner)

; ============================================================================
; Loops (@loop.inner / @loop.outer)
; ============================================================================
[
  (for_statement)
  (while_statement)
] @loop.outer

(for_statement
  body: (_) @loop.inner)

(while_statement
  body: (_) @loop.inner)

; ============================================================================
; Conditionals (@conditional.inner / @conditional.outer)
; ============================================================================
[
  (if_statement)
  (ifx_expression)
] @conditional.outer

(if_statement
  consequence: (_) @conditional.inner)

(if_statement
  (else_clause
    alternative: (_) @conditional.inner))

(ifx_expression
  consequence: (_) @conditional.inner)

(ifx_expression
  alternative: (_) @conditional.inner)

; ============================================================================
; Returns (@return.inner / @return.outer)
; ============================================================================
(return_statement) @return.outer

; Single return value: return x;
(return_statement
  "return"
  .
  (_) @return.inner
  .
  ";")

; Multiple return values: return x, y, z = 1;
(return_statement
  "return"
  .
  (_) @return.inner
  (_) @return.inner
  .
  ";")

; ============================================================================
; Assignments & Declarations (@assignment.inner / @assignment.outer / .lhs / .rhs)
; ============================================================================
[
  (assignment_statement)
  (variable_declaration)
  (const_declaration)
] @assignment.outer

(assignment_statement
  (identifier) @assignment.lhs
  (_) @assignment.rhs @assignment.inner)

(variable_declaration
  name: (_) @assignment.lhs
  value: (_) @assignment.rhs @assignment.inner)

(const_declaration
  name: (_) @assignment.lhs
  value: (_) @assignment.rhs @assignment.inner)

; ============================================================================
; Blocks, Statements, Comments & Numbers
; ============================================================================
(block) @block.inner @block.outer

[
  (expression_statement)
  (assignment_statement)
  (variable_declaration)
  (const_declaration)
  (return_statement)
  (defer_statement)
  (if_statement)
  (for_statement)
  (while_statement)
  (break_statement)
  (continue_statement)
] @statement.outer

(comment) @comment.inner @comment.outer

[
  (integer)
  (float)
] @number.inner
