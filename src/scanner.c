#include "tree_sitter/parser.h"
#include "tree_sitter/alloc.h"
#include <string.h>
#include <wctype.h>

enum Token {
    BLOCK_COMMENT,
    HERE_STRING,
    TRAILING_FLOAT,
    RECOVERY,
    DIR_STRING,
    DIR_IF,
    DIR_IFX,
    DIR_RUN,
    DIR_INSERT,
    DIR_CODE,
    DIR_TYPE,
    DIR_ASM,
    DIR_OVERLAY,
    DIR_ASSERT,
    DIR_MODIFY,
    DIR_COMPLETE,
    DIR_PROGRAM_EXPORT,
    DIR_DECL_PREFIX,
    DIR_BLOCK_MOD,
    DIR_MOD_PARAMS,
    DIR_STMT_SEMI,
    DIR_STMT_EXPR,
    DIR_POKE_NAME,
    DIR_PREFIX_EXPR,
    DIR_STRING_DIR,
    COMPILER_DIRECTIVE,
};

static inline void next(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline bool is_space(int32_t c) {
    return c == ' ' || (c >= '\t' && c <= '\r') || (c >= 128 && iswspace(c));
}

static inline bool is_digit(int32_t c) {
    return c >= '0' && c <= '9';
}

static inline bool is_ident_start_ascii(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_';
}

static inline bool is_ident_cont_ascii(int32_t c) {
    return is_ident_start_ascii(c) || is_digit(c);
}

static inline bool word(int32_t c) {
    return is_ident_cont_ascii(c) || c >= 128;
}

// Keep comments opaque. Delimiters inside them have no other meaning.
static bool comment(TSLexer *lexer) {
    next(lexer);
    if (lexer->lookahead != '*') return false;
    next(lexer);
    unsigned depth = 1;
    while (lexer->lookahead != 0 || !lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        next(lexer);
        if (c == '/' && lexer->lookahead == '*') {
            next(lexer);
            depth++;
        } else if (c == '*' && lexer->lookahead == '/') {
            next(lexer);
            if (--depth == 0) return true;
        }
    }
    return false;
}

// Read the delimiter and body together. No per-parser or serialized state.
// Only a complete word at the start of a possibly indented line closes it.
static bool here_string(TSLexer *lexer) {
    if (!word(lexer->lookahead)) return false;
    int32_t stack_tag[64];
    int32_t *tag = stack_tag;
    size_t length = 0, capacity = 64;
    while (word(lexer->lookahead)) {
        if (length == capacity) {
            size_t new_cap = capacity * 2;
            if (tag == stack_tag) {
                tag = ts_malloc(new_cap * sizeof(*tag));
                memcpy(tag, stack_tag, length * sizeof(*tag));
            } else {
                tag = ts_realloc(tag, new_cap * sizeof(*tag));
            }
            capacity = new_cap;
        }
        tag[length++] = lexer->lookahead;
        next(lexer);
    }
    bool found = false;
    int32_t first = tag[0];
    while (lexer->lookahead != 0 || !lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        next(lexer);
        if (c != '\n' && c != '\r') continue;
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') next(lexer);
        if (lexer->lookahead != first) continue;
        size_t i = 0;
        while (i < length && lexer->lookahead == tag[i]) {
            next(lexer);
            i++;
        }
        if (i == length && !word(lexer->lookahead)) {
            found = true;
            break;
        }
    }
    if (tag != stack_tag) ts_free(tag);
    return found;
}

static int classify_directive(const char *s, size_t len) {
    switch (len) {
        case 2:
            if (memcmp(s, "if", 2) == 0) return DIR_IF;
            if (memcmp(s, "as", 2) == 0) return DIR_DECL_PREFIX;
            return COMPILER_DIRECTIVE;
        case 3:
            if (memcmp(s, "ifx", 3) == 0) return DIR_IFX;
            if (memcmp(s, "run", 3) == 0) return DIR_RUN;
            if (memcmp(s, "asm", 3) == 0) return DIR_ASM;
            return COMPILER_DIRECTIVE;
        case 4:
            if (memcmp(s, "code", 4) == 0) return DIR_CODE;
            if (memcmp(s, "type", 4) == 0) return DIR_TYPE;
            if (memcmp(s, "must", 4) == 0) return DIR_DECL_PREFIX;
            if (memcmp(s, "load", 4) == 0) return DIR_STRING_DIR;
            if (memcmp(s, "char", 4) == 0) return DIR_STRING_DIR;
            return COMPILER_DIRECTIVE;
        case 5:
            if (memcmp(s, "place", 5) == 0) return DIR_STMT_EXPR;
            return COMPILER_DIRECTIVE;
        case 6:
            if (memcmp(s, "string", 6) == 0) return DIR_STRING;
            if (memcmp(s, "insert", 6) == 0) return DIR_INSERT;
            if (memcmp(s, "assert", 6) == 0) return DIR_ASSERT;
            if (memcmp(s, "modify", 6) == 0) return DIR_MODIFY;
            if (memcmp(s, "import", 6) == 0) return DIR_STRING_DIR;
            if (memcmp(s, "no_abc", 6) == 0) return DIR_BLOCK_MOD;
            if (memcmp(s, "no_aoc", 6) == 0) return DIR_BLOCK_MOD;
            return COMPILER_DIRECTIVE;
        case 7:
            if (memcmp(s, "overlay", 7) == 0) return DIR_OVERLAY;
            if (memcmp(s, "through", 7) == 0) return DIR_STMT_SEMI;
            if (memcmp(s, "library", 7) == 0) return DIR_STRING_DIR;
            return COMPILER_DIRECTIVE;
        case 8:
            if (memcmp(s, "complete", 8) == 0) return DIR_COMPLETE;
            if (memcmp(s, "no_reset", 8) == 0) return DIR_DECL_PREFIX;
            return COMPILER_DIRECTIVE;
        case 9:
            if (memcmp(s, "poke_name", 9) == 0) return DIR_POKE_NAME;
            return COMPILER_DIRECTIVE;
        case 10:
            if (memcmp(s, "scope_file", 10) == 0) return DIR_STMT_SEMI;
            return COMPILER_DIRECTIVE;
        case 11:
            if (memcmp(s, "add_context", 11) == 0) return DIR_DECL_PREFIX;
            if (memcmp(s, "placeholder", 11) == 0) return DIR_STMT_EXPR;
            return COMPILER_DIRECTIVE;
        case 12:
            if (memcmp(s, "scope_module", 12) == 0) return DIR_STMT_SEMI;
            if (memcmp(s, "scope_export", 12) == 0) return DIR_STMT_SEMI;
            return COMPILER_DIRECTIVE;
        case 14:
            if (memcmp(s, "program_export", 14) == 0) return DIR_PROGRAM_EXPORT;
            if (memcmp(s, "bake_arguments", 14) == 0) return DIR_PREFIX_EXPR;
            if (memcmp(s, "bake_constants", 14) == 0) return DIR_PREFIX_EXPR;
            if (memcmp(s, "system_library", 14) == 0) return DIR_STRING_DIR;
            return COMPILER_DIRECTIVE;
        case 17:
            if (memcmp(s, "procedure_of_call", 17) == 0) return DIR_PREFIX_EXPR;
            if (memcmp(s, "module_parameters", 17) == 0) return DIR_MOD_PARAMS;
            return COMPILER_DIRECTIVE;
        case 18:
            if (memcmp(s, "program_parameters", 18) == 0) return DIR_MOD_PARAMS;
            return COMPILER_DIRECTIVE;
        default:
            return COMPILER_DIRECTIVE;
    }
}

static bool scan_directive(TSLexer *lexer, const bool *valid) {
    bool any_valid = false;
    for (int i = DIR_STRING; i <= COMPILER_DIRECTIVE; i++) {
        if (valid[i]) { any_valid = true; break; }
    }
    if (!any_valid) return false;
    next(lexer); // consume '#'
    if (!is_ident_start_ascii(lexer->lookahead)) return false;
    char buf[24];
    size_t len = 0;
    while (is_ident_cont_ascii(lexer->lookahead)) {
        if (len < sizeof(buf)) buf[len] = (char)lexer->lookahead;
        len++;
        next(lexer);
    }
    int tok = len <= sizeof(buf) ? classify_directive(buf, len) : COMPILER_DIRECTIVE;
    if (valid[tok]) {
        lexer->result_symbol = tok;
        return true;
    }
    if (tok != COMPILER_DIRECTIVE && valid[COMPILER_DIRECTIVE]) {
        lexer->result_symbol = COMPILER_DIRECTIVE;
        return true;
    }
    return false;
}

bool tree_sitter_jai_external_scanner_scan(void *state, TSLexer *lexer, const bool *valid) {
    (void)state;
    if (valid[RECOVERY]) return false;
    while (is_space(lexer->lookahead)) lexer->advance(lexer, true);
    int32_t c = lexer->lookahead;
    // Block comments are extras before a #string delimiter. Once the
    // delimiter starts, here_string consumes the body as opaque text.
    if (c == '/' && valid[BLOCK_COMMENT]) {
        lexer->result_symbol = BLOCK_COMMENT;
        return comment(lexer);
    }
    if (valid[HERE_STRING]) {
        lexer->result_symbol = HERE_STRING;
        return here_string(lexer);
    }
    if (c == '#') return scan_directive(lexer, valid);
    // Distinguish 1. from 1..5 without consuming the next token.
    if (is_digit(c) && valid[TRAILING_FLOAT]) {
        do next(lexer); while (is_digit(lexer->lookahead) || lexer->lookahead == '_');
        if (lexer->lookahead != '.') return false;
        next(lexer);
        lexer->result_symbol = TRAILING_FLOAT;
        return lexer->lookahead != '.' && !word(lexer->lookahead);
    }
    return false;
}

void *tree_sitter_jai_external_scanner_create(void) { return NULL; }
void tree_sitter_jai_external_scanner_destroy(void *state) { (void)state; }
unsigned tree_sitter_jai_external_scanner_serialize(void *state, char *buffer) {
    (void)state; (void)buffer; return 0;
}
void tree_sitter_jai_external_scanner_deserialize(void *state, const char *buffer, unsigned length) {
    (void)state; (void)buffer; (void)length;
}
