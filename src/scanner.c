#include "tree_sitter/parser.h"
#include "tree_sitter/alloc.h"
#include <wctype.h>

enum Token { BLOCK_COMMENT, HERE_STRING, TRAILING_FLOAT, RECOVERY };

static void next(TSLexer *lexer) { lexer->advance(lexer, false); }

// Keep comments opaque. Delimiters inside them have no other meaning.
static bool comment(TSLexer *lexer) {
    next(lexer);
    if (lexer->lookahead != '*') return false;
    next(lexer);
    unsigned depth = 1;
    while (!lexer->eof(lexer)) {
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

static bool word(int32_t c) { return c == '_' || c >= 128 || iswalnum(c); }

// Read the delimiter and body together. No per-parser or serialized state.
// Only a complete word at the start of a possibly indented line closes it.
static bool here_string(TSLexer *lexer) {
    if (!word(lexer->lookahead)) return false;
    size_t length = 0, capacity = 32;
    int32_t *tag = ts_malloc(capacity * sizeof(*tag));
    while (word(lexer->lookahead)) {
        if (length == capacity) {
            capacity *= 2;
            tag = ts_realloc(tag, capacity * sizeof(*tag));
        }
        tag[length++] = lexer->lookahead;
        next(lexer);
    }
    bool found = false;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        next(lexer);
        if (c != '\n' && c != '\r') continue;
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') next(lexer);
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
    ts_free(tag);
    return found;
}

bool tree_sitter_jai_external_scanner_scan(void *state, TSLexer *lexer, const bool *valid) {
    (void)state;
    if (valid[RECOVERY]) return false;
    while (iswspace(lexer->lookahead)) lexer->advance(lexer, true);
    if (valid[BLOCK_COMMENT] && lexer->lookahead == '/') {
        lexer->result_symbol = BLOCK_COMMENT;
        return comment(lexer);
    }
    if (valid[HERE_STRING]) {
        lexer->result_symbol = HERE_STRING;
        return here_string(lexer);
    }
    // Distinguish 1. from 1..5 without consuming the next token.
    if (valid[TRAILING_FLOAT] && iswdigit(lexer->lookahead)) {
        do next(lexer); while (iswdigit(lexer->lookahead) || lexer->lookahead == '_');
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
