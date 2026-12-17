// Jai's editor grammar. Keep names and delimiters structural, and leave
// evaluation, directive arguments and operator semantics to the compiler.
const list = rule => seq(rule, repeat(seq(',', rule)), optional(','));
const group = (open, item, close) => seq(open, repeat(item), close);
const digits = /[0-9][0-9_]*/;
const hex = /[0-9a-fA-F_]+/;
const exponent = seq(/[eE]/, optional(/[+-]/), digits);
const operators = [
    '+', '-', '*', '/', '%', '!', '~', '&', '|', '^', '&~', '&&', '||',
    '<', '>', '<=', '>=', '==', '!=', '<<', '>>', '<<<', '>>>', '..', '---',
    '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '<<<=', '>>>=',
    '&&=', '||=', '->', '=>', '===', '?', '$', '`',
];

module.exports = grammar({
    name: 'jai',
    word: $ => $.identifier,
    extras: $ => [/\s/, $.comment, $.block_comment, $.note],
    externals: $ => [$.block_comment, $.heredoc_body, $._trailing_float, $._recovery],
    // These prefixes need more than one token of lookahead. Keep both
    // readings until a delimiter or the end of the declaration settles it.
    conflicts: $ => [
        [$.tagged_union_binding, $._value],
        // A bracket group can start either a type or a value.
        [$.assignment_parameters, $.array_literal],
        [$.array_type, $.array_literal],
        [$._initializer, $.array_literal],
        [$._punctuation, $.array_literal],

        // Commas can continue a binding list or start another expression.
        [$._names, $.mixed_assignment],
        [$.procedure_declaration, $.struct_declaration, $.enum_declaration, $._names, $._value],
        [$._names, $.mixed_assignment, $._value],
        [$.mixed_assignment, $._value, $.field_initializer],
        [$.mixed_assignment, $._value],

        // Accept a keyword on its own while its body is being edited.
        [$.keyword, $.while_statement],
        [$.keyword, $.else_clause],
        [$.keyword, $.if_statement],

        // Types, values and parameter lists share syntax.
        [$._value, $.iterator_binding],
        [$._punctuation, $.if_case_statement],
        [$._punctuation, $.polymorphic_type],
        [$._punctuation, $.pointer_type],
        [$.call_expression],
        [$.polymorphic_type, $._value],
        [$.block, $.anonymous_struct_literal],
        [$.named_parameters, $.parenthesized_expression],
        [$.enum_declaration, $.types],
        [$._item, $._element],
        [$.types, $._value],
        [$._value, $.field_initializer],
        [$.keyword, $.procedure_declaration],
        [$._punctuation, $.assignment],
    ],
    rules: {
        source_file: $ => repeat($._item),
        block: $ => group('{', $._item, '}'),

        // A list of editor constructs is also useful for incomplete buffers,
        // macro bodies, and #code fragments that aren't whole statements.
        _item: $ => choice(
            $.procedure_declaration, $.struct_declaration, $.enum_declaration,
            $.const_declaration, $.variable_declaration, $.block, $.if_case_statement, $.tagged_union_binding,
            $.static_if_statement, $.assignment, $.return_statement, $.mixed_assignment,
            $.if_statement, $.while_statement, $.else_clause,
            $.for_statement, $.defer_statement, $.push_context_statement,
            $.using_statement, $.overlay_directive, $.scope_bind_statement,
            $.insert_directive, $.asm_statement, $.keyword,
            $._value, $._punctuation, ';',
        ),
        _punctuation: _ => choice('=,', ':,', ',,', ',', ':', '=', '.', ...operators),
        keyword: _ => choice(
            'if', 'ifx', 'then', 'else', 'while', 'break', 'continue',
            'remove', 'inline', 'no_inline', 'xx', 'interface', 'operator',
            'struct', 'union', 'enum', 'enum_flags',
        ),

        // Dynamic priorities prefer a complete definition over a constant
        // followed by a group, and named fields over standalone '=' tokens.
        // Definition boundaries are used for imenu and defun navigation.
        procedure_declaration: $ => prec.dynamic(12, seq(
            field('name', choice($.identifier, seq('operator', choice(...operators, '[]', '[]=', '*[]')))),
            ':', ':', optional(choice('inline', 'no_inline')),
            choice(
                seq($.procedure, optional($.modify_block), $.block),
                seq(alias($._prototype, $.procedure), ';'),
            ),
        )),
        procedure: $ => prec.right(seq(
            $.named_parameters, optional(seq('->', field('result', $.procedure_returns))),
            repeat($.procedure_modifier),
        )),
        // A bodyless prototype needs a modifier such as #foreign. Otherwise
        // a parenthesized constant like X :: (a + b); would become a defun.
        _prototype: $ => seq(
            $.named_parameters, optional(seq('->', field('result', $.procedure_returns))),
            repeat1($.procedure_modifier),
        ),
        procedure_literal: $ => prec.dynamic(1, seq($.procedure, $.block)),
        named_parameters: $ => group('(', $._item, ')'),
        procedure_returns: $ => prec.right(list(choice($.types, $.named_return))),
        named_return: $ => prec.right(seq(
            field('name', $.identifier), ':',
            choice(seq($.types, optional($.assignment)), $.assignment),
        )),
        procedure_modifier: $ => prec.right(seq($.compiler_directive, optional($.identifier), optional($.string))),
        modify_block: $ => seq(alias('#modify', $.compiler_directive), $.block),
        struct_declaration: $ => prec.dynamic(5, seq(
            field('name', $.identifier), ':', ':', choice('struct', 'union'),
            repeat($.compiler_directive), optional($.tagged_union_kind),
            optional($.named_parameters), optional($.modify_block), $.block,
        )),
        tagged_union_binding: $ => prec.dynamic(3, seq(
            field('tag', $.member_expression), ',,', optional($.variable_declaration), ';',
        )),
        tagged_union_kind: $ => seq($.identifier, ':', $.types),
        enum_declaration: $ => prec.dynamic(5, seq(
            field('name', $.identifier), ':', ':', choice('enum', 'enum_flags'),
            optional($.types), repeat($.compiler_directive), $.block,
        )),
        _names: $ => seq(
            field('name', $.identifier),
            repeat(prec.dynamic(1, seq(',', field('name', $.identifier)))),
        ),
        const_declaration: $ => prec.dynamic(2, prec.right(seq(
            $._names, ':', optional(field('type', $.types)), ':', $._initializer,
        ))),
        variable_declaration: $ => prec.dynamic(2, prec.right(seq(
            $._names, ':',
            choice(seq(field('type', $.types), optional($.assignment)), $.assignment),
        ))),
        mixed_assignment: $ => prec.dynamic(4, seq(
            repeat(seq($.identifier, ',')), $.identifier,
            choice(
                seq(
                    repeat1(seq(choice('=,', ':,'), choice($.identifier, $.member_expression))),
                    repeat(seq(',', $.identifier)), optional('='), optional(':'),
                ),
                seq('=', ':'),
            ),
            $.assignment,
        )),
        assignment: $ => prec.dynamic(1, seq('=', $._initializer)),
        _initializer: $ => choice(
            $._value, $.array_type, $.anonymous_struct_literal, $.keyword, ...operators,
        ),
        types: $ => prec.right(choice(
            $.identifier, $.member_expression, $.array_type, $.pointer_type,
            $.polymorphic_type, $.compiler_directive, $.parameterized_type,
            $.parenthesized_expression,
        )),
        parameterized_type: $ => prec.dynamic(2, seq(choice($.identifier, $.member_expression), $.assignment_parameters)),
        array_type: $ => prec.dynamic(2, seq('[', repeat($._item), ']', $.types)),
        pointer_type: $ => seq('*', $.types),
        polymorphic_type: $ => prec.right(seq('$', $.identifier, optional(seq('/', choice($.identifier, $.array_literal))))),

        // Postfix constructs bind to the preceding value, including a call.
        _value: $ => choice(
            $.identifier, $.integer, $.float, $.boolean, $.null, $.string,
            $.string_directive, $.compiler_directive, $.cast_expression, $.run_directive, $.import, $.load,
            $.parenthesized_expression, $.procedure_literal, $.call_expression, $.member_expression,
            $.index_expression, $.array_literal, $.struct_literal,
        ),
        parenthesized_expression: $ => group('(', $._item, ')'),
        call_expression: $ => prec.dynamic(1, prec.left(8, seq(
            optional('inline'),
            field('function', choice(
                $.identifier, $.procedure_literal, $.member_expression, $.call_expression,
                $.index_expression, $.parenthesized_expression, $.compiler_directive,
            )),
            $.assignment_parameters,
        ))),
        assignment_parameters: $ => group('(', choice($._item, $.anonymous_struct_literal, $.array_type), ')'),
        member_expression: $ => prec.left(9, seq(
            optional($._value), '.', choice(field('member', $.identifier), $.postfix_dereference, $.parenthesized_expression),
        )),
        postfix_dereference: _ => '*',
        index_expression: $ => prec.left(9, seq($._value, '[', repeat($._item), ']')),
        cast_expression: $ => prec.right(seq(
            'cast', repeat(seq(',', $.identifier)), '(',
            choice($.types, repeat1($._item)), ')',
        )),
        array_literal: $ => seq(
            optional(seq(optional(field('type', choice($._value, $.array_type))), '.')),
            '[', repeat($._element), ']',
        ),
        struct_literal: $ => prec.left(9, seq(
            optional(field('type', $._value)), '.', '{', repeat($._element), '}',
        )),
        anonymous_struct_literal: $ => prec.dynamic(3, group('{', $._element, '}')),
        _element: $ => choice(
            $.field_initializer, $.anonymous_struct_literal, $._value, $.keyword, $._punctuation,
        ),
        field_initializer: $ => prec.dynamic(2, seq(field('name', $.identifier), '=', $._initializer)),

        // Only modifiers with distinct editor behavior need dedicated rules.
        if_case_statement: $ => prec.dynamic(4, seq('==', '{', repeat1($.switch_case), '}')),
        switch_case: $ => prec.right(seq(
            'case', repeat(choice($._value, ...operators, ',')), ';', repeat($._item),
        )),
        // Keep simple block conditions together without guessing where a
        // single-line condition ends and the following statement starts.
        if_statement: $ => prec.dynamic(3, seq('if', $._condition, $.block)),
        while_statement: $ => prec.dynamic(3, seq('while', $._condition, $.block)),
        else_clause: $ => prec.dynamic(2, seq('else', $.block)),
        _condition: $ => seq(optional('!'), $._value, repeat(seq(
            choice('==', '!=', '>', '<', '>=', '<=', '&&', '||', '&', '|'),
            optional('!'), $._value,
        ))),
        static_if_statement: $ => prec.right(seq(
            alias('#if', $.compiler_directive),
            optional(seq($.boolean, field('consequence', $.block), optional(seq('else', field('alternative', $.block))))),
        )),
        return_statement: $ => prec.right(seq('return', optional(seq(',', choice('invoker', 'macro_constant'))),
            optional(choice($.anonymous_struct_literal, $._value)))),
        for_statement: $ => prec.right(seq(
            'for', optional(seq($.for_modifier, repeat(seq(optional(','), $.for_modifier)))),
            optional('<'), optional('*'), optional(choice($.iterator_binding, field('iterator', $._value))),
        )),
        iterator_binding: $ => prec.dynamic(6, seq(
            list($.identifier), ':', field('iterator', $._value),
        )),
        for_modifier: $ => prec.dynamic(4, prec.right(seq(
            field('operator', choice('*=', '<=')), $._value, optional($.parenthesized_expression),
        ))),
        scope_modifier: $ => seq('scope', $.assignment_parameters),
        defer_statement: $ => prec.right(seq('defer', optional(seq(',', $.scope_modifier)))),
        push_context_statement: $ => prec.right(seq('push_context',
            optional(seq(',', 'defer_pop', optional($.assignment_parameters))))),
        using_statement: $ => prec.right(seq('using', optional(seq(',', choice('only', 'except', 'map'))))),
        overlay_directive: $ => prec.right(seq(alias('#overlay', $.compiler_directive), $.assignment_parameters, optional('using'))),
        scope_bind_statement: $ => prec.right(seq(alias('#scope_bind', $.compiler_directive),
            $.assignment_parameters, optional($.assignment_parameters))),
        run_directive: $ => prec.right(seq(alias('#run', $.compiler_directive), optional(seq(',', $.identifier)))),
        insert_directive: $ => prec.right(seq(
            alias('#insert', $.compiler_directive), optional(seq(',', $.scope_modifier)),
            optional($.assignment_parameters),
        )),
        asm_statement: $ => seq(alias('#asm', $.compiler_directive), optional(list($.identifier)), $.block),

        import: $ => prec.right(seq(
            alias('#import', $.compiler_directive), optional(seq(',', $.identifier)),
            choice($.string, $.string_directive), optional(seq($.assignment_parameters, optional($.assignment_parameters))),
        )),
        load: $ => seq(alias('#load', $.compiler_directive), $.string),

        // Comments and here strings are opaque to the rest of the grammar.
        compiler_directive: _ => /#[_a-zA-Z][_a-zA-Z0-9]*/,
        identifier: _ => /[_\p{XID_Start}]([_\p{XID_Continue}]|\\\s*[_\p{XID_Continue}])*/,
        boolean: _ => choice('true', 'false'),
        null: _ => 'null',
        integer: _ => token(choice(digits, seq(/0[xX]/, hex), /0[bB][01_]+/, /0[oO][0-7_]+/)),
        float: $ => choice($._trailing_float, token(choice(
            seq(optional(digits), '.', digits, optional(exponent)), seq(digits, exponent),
            seq(/0[hH]/, hex), seq(/0[xXhH]/, hex, optional(seq('.', hex)), /[pP][+-]?/, digits),
        ))),
        string: _ => token(seq('"', repeat(choice(/[^"\\]/, /\\(.|\n)/)), '"')),
        string_directive: $ => seq('#string', optional(seq(',', choice('cr', '\\%'))), $.heredoc_body),
        note: _ => token(seq('@', choice(/[^\s;"{}()]+/, /"[^"]*"/))),
        comment: _ => token(seq('//', /[^\n\r]*/)),
    },
});
