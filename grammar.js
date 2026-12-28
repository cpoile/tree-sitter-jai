// Structural Tree-sitter grammar for Jai.
// Covers modern Jai syntax (beta 0.3.x) with proper statements, operator
// precedence, declarations, types, directives, and minimal GLR ambiguity.

const PREC = {
  IFX: 1,
  LAMBDA: 2,
  RANGE: 3,
  OR: 4,
  AND: 5,
  EQUALITY: 6,
  COMPARE: 7,
  BIT_OR: 8,
  BIT_XOR: 9,
  BIT_AND: 10,
  SHIFT: 11,
  ADD: 12,
  MUL: 13,
  UNARY: 14,
  CALL: 15,
  MEMBER: 16,
};

const commaSep1 = rule => seq(rule, repeat(seq(',', rule)));
const commaSep = rule => optional(seq(commaSep1(rule), optional(',')));
const commaSep1Trail = rule => seq(commaSep1(rule), optional(','));
const val = $ => choice($._expression, $._special_value);
const ifxValue = $ => choice($.ifx_expression, alias($._block_ifx_expression, $.ifx_expression));

const forForm = ($, body) => seq(
  'for',
  repeat($._for_prefix),
  optional($.iterator_binding),
  field('iterator', $._expression),
  field('body', body),
);

// Prefer a case list over equality with an anonymous struct literal.
const caseForm = ($, keyword) => prec(1, prec.dynamic(5, seq(
  keyword,
  optional(alias($._dir_complete, $.compiler_directive)),
  field('condition', $._expression),
  '==',
  '{',
  repeat(choice($.switch_case, $.static_if_statement, $.insert_directive)),
  '}',
)));

const digits = /[0-9][0-9_]*/;
const hex = /[0-9a-fA-F_]+/;
const exponent = seq(/[eE]/, optional(/[+-]/), digits);

const overloadOperators = [
  '+', '-', '*', '/', '%', '==', '!=', '<', '>', '<=', '>=',
  '&', '|', '^', '~', '!', '&&', '||', '<<', '>>', '<<<', '>>>',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '<<<=', '>>>=',
  '[]', '[]=', '*[]',
];

const assignOperators = [
  '=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=',
  '<<=', '>>=', '<<<=', '>>>=', '&&=', '||=',
];

module.exports = grammar({
  name: 'jai',

  word: $ => $.identifier,

  extras: $ => [
    /\s/,
    $.comment,
    $.block_comment,
    $.note,
  ],

  externals: $ => [
    $.block_comment,
    $.heredoc_body,
    $._trailing_float,
    $._recovery,
    $._dir_string,
    $._dir_if,
    $._dir_ifx,
    $._dir_run,
    $._dir_insert,
    $._dir_code,
    $._dir_type,
    $._dir_asm,
    $._dir_overlay,
    $._dir_assert,
    $._dir_modify,
    $._dir_complete,
    $._dir_program_export,
    $._dir_decl_prefix,
    $._dir_block_mod,
    $._dir_mod_params,
    $._dir_stmt_semi,
    $._dir_stmt_expr,
    $._dir_poke_name,
    $._dir_prefix_expr,
    $._dir_string_dir,
    $.compiler_directive,
  ],

  inline: $ => [
    $._call_arg,
    $._struct_element,
  ],

  conflicts: $ => [
    [$._lvalue, $._unary_or_postfix],
    [$._postfix_expression, $.const_declaration, $.variable_declaration],
    [$.parameter, $.parenthesized_type],
    [$.push_context_statement, $.parenthesized_expression],
  ],

  rules: {
    source_file: $ => repeat($._statement),

    block: $ => prec(1, seq('{', repeat($._statement), '}')),

    _block_modifier_statement: $ => prec.right(seq(
      alias($._dir_block_mod, $.compiler_directive),
      $._statement,
    )),

    _statement: $ => choice(
      ';',
      $.block,
      $._block_modifier_statement,
      $.procedure_declaration,
      $.struct_declaration,
      $.enum_declaration,
      $.const_declaration,
      $.variable_declaration,
      $.mixed_assignment,
      $.assignment_statement,
      $.tagged_union_binding,
      $.struct_type,
      $.enum_type,
      $.if_statement,
      $.if_case_statement,
      $.static_if_statement,
      $.static_if_case_statement,
      $.while_statement,
      $.for_statement,
      $.return_statement,
      $.break_statement,
      $.continue_statement,
      $.remove_statement,
      $.defer_statement,
      $.push_context_statement,
      $.using_statement,
      $.asm_statement,
      $.scope_directive,
      $.module_parameters_directive,
      $.insert_directive,
      $.assert_directive,
      $.place_directive,
      $.poke_name_directive,
      $.overlay_statement,
      $.expression_statement,
    ),

    // -------------------------------------------------------------------------
    // Declarations
    // -------------------------------------------------------------------------

    _decl_prefix: $ => choice(
      seq(alias($._dir_program_export, $.compiler_directive), optional($.string)),
      alias($._dir_decl_prefix, $.compiler_directive),
    ),

    operator_name: _ => seq('operator', choice(...overloadOperators)),

    procedure_declaration: $ => prec(1, prec.dynamic(8, seq(
      repeat($._decl_prefix),
      field('name', choice($.identifier, $.operator_name)),
      '::',
      optional(choice('inline', 'no_inline')),
      choice(
        seq($.procedure, optional($.modify_block), $.block),
        seq(alias($._prototype, $.procedure), ';'),
      ),
    ))),

    procedure: $ => prec.right(seq(
      alias($._literal_parameters, $.named_parameters),
      optional(seq('->', field('result', $.procedure_returns))),
      repeat($.procedure_modifier),
    )),

    _prototype: $ => prec(1, prec.right(seq(
      alias($._literal_parameters, $.named_parameters),
      optional(seq('->', field('result', $.procedure_returns))),
      repeat1($.procedure_modifier),
    ))),

    procedure_literal: $ => prec.dynamic(2, seq(
      $.procedure,
      optional($.modify_block),
      $.block,
    )),

    _literal_parameters: $ => seq('(', commaSep(alias($._named_parameter, $.parameter)), ')'),

    _named_parameter: $ => seq(
      repeat($._param_prefix),
      optional(choice('$', '$$')),
      field('name', $.identifier),
      ':',
      choice(
        seq(field('type', $.types), optional(seq(choice('=', ':'), val($)))),
        seq(choice('=', ':'), val($)),
      ),
    ),

    named_parameters: $ => seq('(', commaSep($.parameter), ')'),

    _param_prefix: $ => choice(
      $.using_prefix,
      $.compiler_directive,
      '`',
    ),

    parameter: $ => choice(
      $._named_parameter,
      seq(repeat($._param_prefix), field('type', $.types)),
    ),

    procedure_returns: $ => prec.right(choice(
      prec(1, seq('(', commaSep(choice($.named_return, $.types)), ')')),
      commaSep1(choice($.named_return, $.types)),
    )),

    named_return: $ => prec(1, prec.right(seq(
      optional($.compiler_directive),
      field('name', $.identifier),
      ':',
      choice(
        seq(field('type', $.types), optional(seq('=', val($)))),
        seq('=', val($)),
      ),
    ))),

    procedure_modifier: $ => prec.right(seq(
      $.compiler_directive,
      optional(choice($.identifier, $.integer, $.parenthesized_expression)),
      optional($.string),
    )),

    modify_block: $ => seq(alias($._dir_modify, $.compiler_directive), $.block),

    struct_declaration: $ => prec(1, prec.dynamic(6, seq(
      repeat($._decl_prefix),
      field('name', $.identifier),
      '::',
      $._struct_body,
    ))),

    _struct_body: $ => prec.right(seq(
      choice('struct', 'union'),
      repeat(choice($._struct_modifier, $.tagged_union_kind, $.named_parameters)),
      optional($.modify_block),
      $.block,
      optional($.compiler_directive),
    )),

    _struct_modifier: $ => prec.right(seq(
      $.compiler_directive,
      optional(choice($.integer, $.parenthesized_expression)),
    )),

    tagged_union_kind: $ => seq(field('name', $.identifier), ':', field('type', $.types)),

    tagged_union_binding: $ => prec(-1, prec.right(seq(
      field('tag', $.member_expression),
      ',,',
      optional(choice($.variable_declaration, $.const_declaration)),
      optional(';'),
    ))),

    enum_declaration: $ => prec(1, prec.dynamic(6, seq(
      repeat($._decl_prefix),
      field('name', $.identifier),
      '::',
      $._enum_body,
    ))),

    _enum_body: $ => seq(
      choice('enum', 'enum_flags'),
      optional(field('type', $.types)),
      repeat(prec(1, $.compiler_directive)),
      $.block,
    ),

    _const_value: $ => choice(
      alias($._multi_ret_directive_type, $.directive_type),
      $._expression,
      alias($._block_ifx_expression, $.ifx_expression),
      $.anonymous_struct_literal,
      $.directive_type,
      $.code_expression,
      alias($._code_statement, $.code_expression),
      $.run_block,
    ),

    const_declaration: $ => prec.dynamic(3, prec.right(seq(
      repeat($._decl_prefix),
      choice(
        field('name', $.operator_name),
        commaSep1(seq(optional('`'), field('name', $.identifier))),
      ),
      choice(
        seq(choice('::', seq(':', ':')), field('value', commaSep1($._const_value))),
        seq(':', field('type', $.types), ':', field('value', commaSep1(val($)))),
      ),
      optional(';'),
    ))),

    variable_declaration: $ => prec.dynamic(3, prec.right(seq(
      repeat($._decl_prefix),
      commaSep1(seq(optional('`'), field('name', $.identifier))),
      ':',
      choice(
        prec(-1, field('type', choice($.struct_type, $.enum_type, $.run_block))),
        seq(
          choice(
            seq(field('type', choice($.types, alias($._multi_ret_proc_type, $.procedure))), optional(seq('=', field('value', commaSep1(val($)))))),
            seq('=', field('value', commaSep1(val($)))),
          ),
          repeat($._var_modifier),
          ';',
        ),
        prec(-1, seq(
          optional(field('type', $.types)),
          '=',
          field('value', choice($.string_directive, $.procedure_literal, alias($._block_ifx_expression, $.ifx_expression))),
        )),
      ),
    ))),

    _var_modifier: $ => prec.right(seq(
      $.compiler_directive,
      optional(choice($.identifier, $.integer, $.parenthesized_expression)),
      optional($.string),
    )),

    _lvalue: $ => choice(
      $._postfix_expression,
      prec(-1, seq(choice('*', '<<', '`', seq('(', '.', '*', ')')), $._lvalue)),
    ),

    mixed_assignment: $ => prec.dynamic(5, seq(
      commaSep1($._lvalue),
      choice(
        seq(repeat1(seq(choice('=,', ':,'), commaSep1($._lvalue))), choice('=', seq(':', '='), seq('=', ':', '='))),
        seq('=', ':', '='),
      ),
      commaSep1(val($)),
      ';',
    )),

    _assign_op: _ => choice(...assignOperators),

    assignment_statement: $ => prec(1, prec.dynamic(2, prec.right(seq(
      choice(
        commaSep1($._lvalue),
        seq(choice('<<', seq('(', '.', '*', ')')), $.cast_expression),
      ),
      field('operator', $._assign_op),
      choice(
        prec(-1, choice($.string_directive, $.procedure_literal, alias($._block_ifx_expression, $.ifx_expression))),
        seq(commaSep1(val($)), ';'),
      ),
    )))),

    expression_statement: $ => choice(
      seq($._expression, ';'),
      prec.right(seq(alias($._block_ifx_expression, $.ifx_expression), optional(';'))),
      prec.right(1, seq($.run_block, optional(';'))),
      prec.right(1, seq(alias($._dir_run, $.compiler_directive), repeat(seq(',', $.identifier)), $.assignment_statement)),
    ),

    // -------------------------------------------------------------------------
    // Control Flow Statements
    // -------------------------------------------------------------------------

    if_statement: $ => prec.right(seq(
      'if',
      field('condition', $._expression),
      optional('then'),
      field('consequence', $._statement),
      optional($.else_clause),
    )),

    else_clause: $ => prec.right(seq(
      'else',
      field('alternative', $._statement),
    )),

    if_case_statement: $ => caseForm($, 'if'),

    static_if_statement: $ => prec.right(seq(
      alias($._dir_if, $.compiler_directive),
      field('condition', $._expression),
      optional('then'),
      field('consequence', $._statement),
      optional(seq('else', field('alternative', $._statement))),
    )),

    static_if_case_statement: $ => caseForm($, alias($._dir_if, $.compiler_directive)),

    switch_case: $ => prec.right(seq(
      'case',
      optional(commaSep1($._expression)),
      ';',
      repeat($._statement),
    )),

    while_statement: $ => prec.right(seq(
      'while',
      optional(seq(field('label', $.identifier), ':', '=')),
      field('condition', $._expression),
      field('body', $._statement),
    )),

    _for_prefix: $ => choice(
      prec(1, $.compiler_directive),
      seq(':', field('expansion', $.identifier)),
      seq($.for_modifier, optional(',')),
      prec(PREC.UNARY + 1, '<'),
      prec(PREC.UNARY + 1, '*'),
    ),

    for_statement: $ => prec.right(forForm($, $._statement)),

    for_modifier: $ => prec.right(seq(
      field('operator', choice('*=', '<=')),
      $._unary_or_postfix,
    )),

    iterator_binding: $ => prec.dynamic(4, seq(
      commaSep1(seq(optional('`'), $.identifier)),
      ':',
    )),

    return_statement: $ => seq(
      optional('`'),
      'return',
      optional(seq(',', $.identifier)),
      choice(
        seq(optional(commaSep1Trail(choice($.field_initializer, val($)))), ';'),
        prec(-1, choice($.code_expression, alias($._code_statement, $.code_expression))),
      ),
    ),

    break_statement: $ => seq('break', optional($.identifier), ';'),
    continue_statement: $ => seq('continue', optional($.identifier), ';'),
    remove_statement: $ => seq('remove', optional($.identifier), ';'),

    defer_statement: $ => prec.right(seq(
      optional('`'),
      'defer',
      optional(seq(',', $.scope_modifier)),
      field('body', $._statement),
    )),

    scope_modifier: $ => seq($.identifier, '(', optional($._expression), ')'),

    push_context_statement: $ => prec.right(seq(
      optional('`'),
      'push_context',
      choice(
        seq(',', $.identifier, optional(seq('(', $._expression, ')')), field('context', $._expression), ';'),
        field('body', $.block),
        seq(field('context', $._expression), field('body', $._statement)),
      ),
    )),

    using_prefix: $ => seq(
      'using',
      optional(seq(
        ',',
        $.identifier,
        choice(
          seq('(', commaSep($._expression), ')'),
          seq(choice('.[', '['), commaSep(val($)), ']'),
          $.run_expression,
          $.identifier,
        ),
      )),
    ),

    using_statement: $ => prec.right(seq(
      repeat($._decl_prefix),
      $.using_prefix,
      choice(
        $.enum_declaration,
        $.struct_declaration,
        $.variable_declaration,
        $.const_declaration,
        seq($.struct_type, optional(';')),
        seq($.enum_type, optional(';')),
        seq($._expression, optional(';')),
      ),
    )),

    // -------------------------------------------------------------------------
    // Directives (statements)
    // -------------------------------------------------------------------------

    scope_directive: $ => prec.right(seq(
      alias($._dir_stmt_semi, $.compiler_directive),
      optional(';'),
    )),

    module_parameters_directive: $ => prec.right(seq(
      alias($._dir_mod_params, $.compiler_directive),
      $.named_parameters,
      optional($.named_parameters),
      optional(';'),
    )),

    _insert_override_val: $ => choice(
      $.block,
      seq(choice('break', 'continue', 'remove'), optional($.identifier)),
      seq(alias($._dir_assert, $.compiler_directive), choice(
        seq('(', $._expression, ',', $.string, ')'),
        seq($._expression, optional($.string)),
      )),
      $._expression,
    ),

    insert_directive: $ => prec.right(seq(
      alias($._dir_insert, $.compiler_directive),
      optional(seq(',', $.scope_modifier)),
      optional(seq(
        '(',
        commaSep1Trail(seq(choice('break', 'continue', 'remove', $.identifier), '=', $._insert_override_val)),
        ')',
      )),
      choice(
        seq('->', field('result', $.types), $.block, optional(';')),
        seq($._expression, optional(';')),
      ),
    )),

    assert_directive: $ => seq(
      alias($._dir_assert, $.compiler_directive),
      optional(seq(',', $.identifier)),
      choice(
        seq('(', $._expression, ',', $.string, ')'),
        seq($._expression, optional($.string)),
      ),
      ';',
    ),

    poke_name_directive: $ => seq(
      alias($._dir_poke_name, $.compiler_directive),
      $.identifier,
      $.identifier,
      ';',
    ),

    place_directive: $ => seq(
      alias($._dir_stmt_expr, $.compiler_directive),
      $._expression,
      ';',
    ),

    overlay_statement: $ => seq(
      alias($._dir_overlay, $.compiler_directive),
      '(', $._expression, ')',
      choice($.using_statement, $.variable_declaration),
    ),

    asm_statement: $ => seq(
      alias($._dir_asm, $.compiler_directive),
      optional(commaSep1($.identifier)),
      $.asm_body,
    ),

    asm_body: $ => seq('{', repeat($._asm_item), '}'),

    _asm_item: $ => choice(
      seq('{', repeat($._asm_item), '}'),
      seq('(', repeat($._asm_item), ')'),
      seq('[', repeat($._asm_item), ']'),
      $.identifier,
      $.integer,
      $.float,
      $.string,
      $.compiler_directive,
      ',', ';', ':', '.', '?', '!', '+', '-', '*', '/', '%', '&', '|', '^', '~',
      '<', '>', '=', '<<', '>>', '==', '!=', '<=', '>=', '->', '=>', '..', '$',
    ),

    // -------------------------------------------------------------------------
    // Types
    // -------------------------------------------------------------------------

    types: $ => prec.right(choice(
      $.identifier,
      $.member_type,
      $.pointer_type,
      $.array_type,
      $.varargs_type,
      $.polymorphic_type,
      $.parameterized_type,
      $.procedure_type,
      $.struct_type,
      $.enum_type,
      $.directive_type,
      $.parenthesized_type,
      $.compiler_directive,
      alias($._type_run, $.run_expression),
    )),

    _type_run: $ => seq(
      alias($._dir_run, $.compiler_directive),
      repeat(seq(',', $.identifier)),
      $._postfix_expression,
    ),

    member_type: $ => prec.left(PREC.MEMBER, seq(
      choice($.identifier, $.member_type, $.parameterized_type),
      '.',
      field('member', $.identifier),
    )),

    pointer_type: $ => prec.right(seq('*', $.types)),

    array_type: $ => prec.right(PREC.MEMBER + 1, seq(
      '[',
      optional(choice('..', $._expression)),
      ']',
      $.types,
    )),

    varargs_type: $ => prec.right(seq('..', $.types)),

    polymorphic_type: $ => prec.right(PREC.UNARY, seq(
      choice('$', '$$'),
      $.identifier,
      optional(seq('/', optional('interface'), choice($.types, alias($._type_list, $.array_literal)))),
    )),

    // Alias the entire rule. Aliasing a sequence labels each token separately.
    _type_list: $ => seq('.[', commaSep($.types), ']'),

    parameterized_type: $ => prec.left(PREC.CALL, seq(
      choice($.identifier, $.member_type),
      $.assignment_parameters,
    )),

    _type_named_return: $ => prec(1, seq(
      optional($.compiler_directive),
      field('name', $.identifier),
      ':',
      field('type', $.types),
    )),

    _type_procedure: $ => prec.right(seq(
      $.named_parameters,
      optional(seq('->', field('result', choice(
        prec(1, seq('(', choice(
          seq(alias($._type_named_return, $.named_return), optional(seq(',', optional(commaSep1Trail(choice(alias($._type_named_return, $.named_return), $.types)))))),
          seq($.types, ',', commaSep1Trail(choice(alias($._type_named_return, $.named_return), $.types))),
        ), ')')),
        alias($._type_named_return, $.named_return),
        $.types,
      )))),
      repeat($.procedure_modifier),
    )),

    _multi_ret_proc_type: $ => prec.right(seq(
      $.named_parameters,
      '->',
      field('result', alias($._multi_ret_types, $.procedure_returns)),
      repeat($.procedure_modifier),
    )),

    _multi_ret_types: $ => prec.right(seq(
      choice(alias($._type_named_return, $.named_return), $.types),
      ',',
      commaSep1(choice(alias($._type_named_return, $.named_return), $.types)),
    )),

    procedure_type: $ => prec.right(alias($._type_procedure, $.procedure)),

    struct_type: $ => $._struct_body,
    enum_type: $ => $._enum_body,

    directive_type: $ => prec.right(seq(
      alias($._dir_type, $.compiler_directive),
      optional(seq(',', $.identifier)),
      $.types,
    )),

    _multi_ret_directive_type: $ => prec.right(seq(
      alias($._dir_type, $.compiler_directive),
      optional(seq(',', $.identifier)),
      alias($._multi_ret_proc_type, $.procedure),
    )),

    parenthesized_type: $ => seq('(', $.types, ')'),

    // -------------------------------------------------------------------------
    // Expressions
    // -------------------------------------------------------------------------

    _special_value: $ => choice(
      $.anonymous_struct_literal,
      alias($._anon_struct_binary, $.binary_expression),
      $.procedure_literal,
      alias($._proc_call, $.call_expression),
      alias($._block_ifx_expression, $.ifx_expression),
      $.struct_type,
      $.enum_type,
      $.directive_type,
      $.code_expression,
      $.run_block,
    ),

    _anon_struct_binary: $ => prec(1, seq(
      field('left', $.anonymous_struct_literal),
      field('operator', choice('+', '-', '*', '/', '==', '!=')),
      field('right', choice($._expression, $.anonymous_struct_literal)),
    )),

    _proc_call: $ => prec(1, seq(
      field('function', $.procedure_literal),
      $.assignment_parameters,
    )),

    _expression: $ => choice(
      $.ifx_expression,
      $.quick_lambda,
      $.range_expression,
      $.binary_expression,
      alias($._cast_ifx, $.cast_expression),
      alias($._xx_ifx, $.unary_expression),
      $.array_type,
      alias($._ptr_compound_type, $.pointer_type),
      $._unary_or_postfix,
      $.polymorphic_type,
    ),

    _ptr_compound_type: $ => prec(-1, seq('*', choice($.array_type, $.struct_type, $.enum_type))),

    _cast_ifx: $ => prec.right(PREC.IFX, seq(
      'cast',
      repeat(seq(',', $.identifier)),
      '(',
      field('type', $.types),
      ')',
      field('value', ifxValue($)),
    )),

    _xx_ifx: $ => prec.right(PREC.IFX, seq(
      field('operator', seq('xx', optional(seq(',', $.identifier)))),
      field('operand', ifxValue($)),
    )),

    _unary_or_postfix: $ => choice(
      $.unary_expression,
      $.cast_expression,
      $.run_expression,
      $.insert_expression,
      $.directive_prefix_expression,
      $.import,
      $._postfix_expression,
    ),

    _postfix_expression: $ => choice(
      $.call_expression,
      $.member_expression,
      $.index_expression,
      $.struct_literal,
      $.array_literal,
      alias($._cast_call, $.cast_expression),
      $.identifier,
      $.integer,
      $.float,
      $.boolean,
      $.null,
      $.uninitialized,
      $.string,
      $.string_directive,
      $.compiler_directive,
      $.parenthesized_expression,
    ),

    parenthesized_expression: $ => seq('(', val($), ')'),

    _block_ifx_expression: $ => choice(
      caseForm($, choice('ifx', alias($._dir_ifx, $.compiler_directive))),
      prec.right(PREC.IFX, seq(
        choice('ifx', alias($._dir_ifx, $.compiler_directive)),
        field('condition', $._expression),
        optional('then'),
        field('consequence', $.block),
        optional(seq('else', field('alternative', $.block))),
      )),
    ),

    ifx_expression: $ => prec.right(PREC.IFX, seq(
      choice('ifx', alias($._dir_ifx, $.compiler_directive)),
      field('condition', $._expression),
      optional(choice(
        seq(optional('then'), field('consequence', $._expression), optional(seq('else', field('alternative', val($))))),
        seq(optional('then'), field('consequence', $.block), 'else', field('alternative', $._expression)),
        seq('else', field('alternative', val($))),
      )),
    )),

    quick_lambda: $ => prec.right(PREC.LAMBDA, seq(
      choice(
        $.identifier,
        $.parenthesized_expression,
        seq('(', ')'),
        seq('(', $.identifier, ',', commaSep1Trail($.identifier), ')'),
      ),
      '=>',
      choice($.block, $._expression),
    )),

    range_expression: $ => prec.left(PREC.RANGE, seq(
      field('left', $._expression),
      '..',
      field('right', $._expression),
    )),

    _eq_op: _ => choice('==', '!=', '==='),
    _cmp_op: _ => choice('<', '<=', '>', '>='),
    _bit_and_op: _ => choice('&', '&~'),
    _rshift_op: _ => choice('>>', '<<<', '>>>'),
    _div_op: _ => choice('/', '%'),

    binary_expression: $ => choice(
      prec.left(PREC.OR, seq(field('left', $._expression), field('operator', '||'), field('right', $._expression))),
      prec.left(PREC.AND, seq(field('left', $._expression), field('operator', '&&'), field('right', $._expression))),
      prec.left(PREC.EQUALITY, seq(field('left', $._expression), field('operator', $._eq_op), field('right', choice($._expression, $.anonymous_struct_literal)))),
      prec.left(PREC.COMPARE, seq(field('left', $._expression), field('operator', $._cmp_op), field('right', $._expression))),
      prec.left(PREC.BIT_OR, seq(field('left', $._expression), field('operator', '|'), field('right', $._expression))),
      prec.left(PREC.BIT_XOR, seq(field('left', $._expression), field('operator', '^'), field('right', $._expression))),
      prec.left(PREC.BIT_XOR, seq(field('left', $._expression), field('operator', '~'), field('right', $._expression))),
      prec.left(PREC.BIT_AND, seq(field('left', $._expression), field('operator', $._bit_and_op), field('right', $._expression))),
      prec.left(PREC.SHIFT, seq(field('left', $._expression), field('operator', '<<'), field('right', $._expression))),
      prec.left(PREC.SHIFT, seq(field('left', $._expression), field('operator', $._rshift_op), field('right', $._expression))),
      prec.left(PREC.ADD, seq(field('left', $._expression), field('operator', '+'), field('right', choice($._expression, $.anonymous_struct_literal)))),
      prec.left(PREC.ADD, seq(field('left', $._expression), field('operator', '-'), field('right', choice($._expression, $.anonymous_struct_literal)))),
      prec.left(PREC.MUL, seq(field('left', $._expression), field('operator', '*'), field('right', $._expression))),
      prec.left(PREC.MUL, seq(field('left', $._expression), field('operator', $._div_op), field('right', $._expression))),
    ),

    unary_expression: $ => prec(-1, seq(
      field('operator', choice(
        '+', '-', '!', '~', '*', '<<', '`', '..', 'inline', 'no_inline',
        seq('(', '.', '*', ')'),
        seq('xx', optional(seq(',', $.identifier))),
      )),
      field('operand', choice($._unary_or_postfix, $.anonymous_struct_literal)),
    )),

    _cast_call: $ => seq(
      'cast',
      repeat(seq(',', $.identifier)),
      '(',
      field('type', $.types),
      ',',
      field('value', choice($._expression, $.anonymous_struct_literal)),
      ')',
    ),

    cast_expression: $ => prec(-1, seq(
      'cast',
      repeat(seq(',', $.identifier)),
      '(',
      field('type', $.types),
      ')',
      field('value', choice($._unary_or_postfix, $.anonymous_struct_literal)),
    )),

    call_expression: $ => prec.left(PREC.CALL, seq(
      field('function', $._postfix_expression),
      $.assignment_parameters,
    )),

    assignment_parameters: $ => seq(
      '(',
      optional(choice(
        seq(commaSep1Trail($._call_arg), optional(seq(',,', commaSep1Trail($._call_arg)))),
        seq(',,', commaSep1Trail($._call_arg)),
      )),
      ')',
    ),

    _call_arg: $ => choice(
      alias($._code_argument, $.code_expression),
      $.field_initializer,
      val($),
    ),

    member_expression: $ => prec.left(PREC.MEMBER, choice(
      seq(
        field('object', $._postfix_expression),
        '.',
        choice(
          field('member', choice($.identifier, $.operator_name, alias($._insert_member, $.insert_expression))),
          $.postfix_dereference,
          seq('(', field('type', $.types), ')'),
        ),
      ),
      seq('.', field('member', $.identifier)),
    )),

    _insert_member: $ => seq(
      alias($._dir_insert, $.compiler_directive),
      choice($.identifier, $.string, $.parenthesized_expression),
    ),

    postfix_dereference: _ => '*',

    index_expression: $ => prec.left(PREC.MEMBER, seq(
      field('object', $._postfix_expression),
      '[',
      field('index', $._expression),
      ']',
    )),

    struct_literal: $ => prec.left(PREC.MEMBER, seq(
      optional(field('type', choice($._postfix_expression, $.array_type, $.struct_type))),
      '.{',
      commaSep($._struct_element),
      '}',
    )),

    anonymous_struct_literal: $ => seq(
      '{',
      commaSep($._struct_element),
      '}',
    ),

    _struct_element: $ => choice(
      $.field_initializer,
      val($),
    ),

    field_initializer: $ => prec.right(seq(
      field('name', choice($.identifier, $.member_expression, $.index_expression, seq('$', $.identifier))),
      '=',
      field('value', val($)),
    )),

    array_literal: $ => prec.left(PREC.MEMBER, seq(
      choice(
        seq(optional(field('type', choice($._postfix_expression, $.array_type, $.struct_type))), '.['),
        '[',
      ),
      commaSep(val($)),
      ']',
    )),

    // -------------------------------------------------------------------------
    // Directive Expressions
    // -------------------------------------------------------------------------

    code_expression: $ => prec.right(PREC.UNARY, seq(
      alias($._dir_code, $.compiler_directive),
      choice(
        seq(',', $.null),
        seq(optional(seq(',', $.identifier)), choice($.block, $._expression)),
      ),
    )),

    // A comma or ')' terminates these quotes. Keep them local to call
    // arguments so ordinary statements still require their terminators.
    _code_argument: $ => prec.right(seq(
      alias($._dir_code, $.compiler_directive),
      optional(seq(',', $.identifier)),
      choice(
        alias($._quoted_for, $.for_statement),
        alias($._quoted_variable, $.variable_declaration),
        alias($._quoted_assignment, $.assignment_statement),
      ),
    )),

    _quoted_for: $ => forForm($, $.block),

    _quoted_variable: $ => seq(
      field('name', $.identifier), ':',
      choice(
        seq(field('type', $.types), optional(seq('=', field('value', val($))))),
        seq('=', field('value', val($))),
      ),
    ),

    _quoted_assignment: $ => seq(
      $._lvalue, field('operator', $._assign_op), val($),
    ),

    _code_statement: $ => prec.right(seq(
      alias($._dir_code, $.compiler_directive),
      optional(seq(',', $.identifier)),
      choice(
        $.using_statement,
        $.const_declaration,
        $.variable_declaration,
        $.assignment_statement,
        $.return_statement,
      ),
    )),

    run_block: $ => seq(
      alias($._dir_run, $.compiler_directive),
      repeat(seq(',', $.identifier)),
      optional(seq('->', field('result', $.procedure_returns))),
      $.block,
    ),

    run_expression: $ => prec.right(PREC.UNARY, seq(
      alias($._dir_run, $.compiler_directive),
      repeat(seq(',', $.identifier)),
      choice($._expression, alias($._proc_call, $.call_expression)),
    )),

    insert_expression: $ => prec(-1, seq(
      alias($._dir_insert, $.compiler_directive),
      optional(seq(',', $.scope_modifier)),
      $._unary_or_postfix,
    )),

    directive_prefix_expression: $ => prec.right(PREC.UNARY, seq(
      alias($._dir_prefix_expr, $.compiler_directive),
      $._expression,
    )),

    import: $ => prec.right(seq(
      alias($._dir_string_dir, $.compiler_directive),
      repeat(seq(',', $.identifier)),
      choice($.string, $.string_directive),
      optional(seq($.assignment_parameters, optional($.assignment_parameters))),
    )),

    // -------------------------------------------------------------------------
    // Lexical Tokens
    // -------------------------------------------------------------------------

    identifier: _ => /[_a-zA-Z\u00A0-\u{10FFFF}]([_a-zA-Z0-9\u00A0-\u{10FFFF}]|\\\s*[_a-zA-Z0-9\u00A0-\u{10FFFF}])*/u,
    boolean: _ => choice('true', 'false'),
    null: _ => 'null',
    uninitialized: _ => '---',
    integer: _ => token(choice(digits, seq(/0[xX]/, hex), /0[bB][01_]+/, /0[oO][0-7_]+/)),
    float: $ => choice(
      $._trailing_float,
      token(choice(
        seq(optional(digits), '.', digits, optional(exponent)),
        seq(digits, exponent),
        seq(/0[hH]/, hex),
        seq(/0[xXhH]/, hex, optional(seq('.', hex)), /[pP][+-]?/, digits),
      )),
    ),
    string: _ => token(seq('"', repeat(choice(/[^"\\]/, /\\(.|\n)/)), '"')),
    string_directive: $ => seq(
      alias($._dir_string, '#string'),
      repeat(seq(',', choice($.identifier, '\\%'))),
      $.heredoc_body,
    ),
    note: _ => token(seq('@', choice(/[^\s;"{}()]+(?:\([^)]*\))?/, /"[^"]*"/))),
    comment: _ => token(seq('//', /[^\n\r]*/)),
  },
});
