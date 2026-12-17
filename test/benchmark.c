// Compile with the parser being measured. Read one source path per line.
// Pass a previous report to replay its byte positions on the same file list.
#define _POSIX_C_SOURCE 200809L
#include <tree_sitter/api.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

const TSLanguage *tree_sitter_jai(void);

static double milliseconds(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1000.0 + t.tv_nsec / 1e6;
}

static int identifier(TSNode root, int size) {
    for (int i = size / 2; i < size; i++) {
        TSNode n = ts_node_named_descendant_for_byte_range(root, i, i + 1);
        if (ts_node_is_null(n)) break;
        if (!strcmp(ts_node_type(n), "identifier")) return ts_node_start_byte(n);
        if (!ts_node_named_child_count(n) && ts_node_end_byte(n) > (unsigned)i)
            i = ts_node_end_byte(n) - 1;
    }
    return -1;
}

// Both trees use the same language and interned field names.
static bool equal(TSNode a, TSNode b) {
    if (ts_node_symbol(a) != ts_node_symbol(b) ||
        ts_node_start_byte(a) != ts_node_start_byte(b) ||
        ts_node_end_byte(a) != ts_node_end_byte(b) ||
        ts_node_is_missing(a) != ts_node_is_missing(b) ||
        ts_node_child_count(a) != ts_node_child_count(b)) return false;
    for (unsigned i = 0; i < ts_node_child_count(a); i++) {
        if (ts_node_field_name_for_child(a, i) != ts_node_field_name_for_child(b, i) ||
            !equal(ts_node_child(a, i), ts_node_child(b, i))) return false;
    }
    return true;
}

int main(int argc, char **argv) {
    TSParser *parser = ts_parser_new();
    if (!ts_parser_set_language(parser, tree_sitter_jai())) return 1;
    FILE *replay = argc > 1 ? fopen(argv[1], "r") : NULL;
    if (argc > 1 && !replay) { perror(argv[1]); return 1; }
    bool mismatch = false;
    char path[4096], line[8192];
    while (fgets(path, sizeof(path), stdin)) {
        path[strcspn(path, "\r\n")] = 0;
        FILE *f = fopen(path, "rb");
        if (!f) { perror(path); return 1; }
        fseek(f, 0, SEEK_END);
        long size = ftell(f);
        if (size < 0 || size > INT_MAX) return 1;
        rewind(f);
        char *src = malloc(size + 1);
        if (!src || fread(src, 1, size, f) != (size_t)size) return 1;
        fclose(f);

        double start = milliseconds();
        TSTree *tree = ts_parser_parse_string(parser, NULL, src, size);
        double full = milliseconds() - start;
        TSNode root = ts_tree_root_node(tree);
        int pos;
        if (replay) {
            long old_size;
            int offset = 0;
            if (!fgets(line, sizeof(line), replay) ||
                sscanf(line, "%d %ld %*d %*f %*f %*d %n", &pos, &old_size, &offset) != 2 ||
                size != old_size || pos >= size || pos < -1) return 1;
            line[strcspn(line, "\r\n")] = 0;
            if (strcmp(line + offset, path)) return 1;
        } else {
            pos = identifier(root, size);
        }
        if (pos >= 0 && (unsigned char)src[pos] >= 128) pos = -1;
        double edit = -1;
        bool same = true, error = ts_node_has_error(root);
        if (pos >= 0) {
            TSPoint x = {0, 0};
            for (int i = 0; i < pos; i++) {
                if (src[i] == '\n') { x.row++; x.column = 0; }
                else x.column++;
            }
            TSPoint y = {x.row, x.column + 1};
            TSInputEdit change = {pos, pos+1, pos+1, x, y, y};
            src[pos] = src[pos] == 'z' ? 'q' : 'z';
            start = milliseconds();
            ts_tree_edit(tree, &change);
            TSTree *next = ts_parser_parse_string(parser, tree, src, size);
            edit = milliseconds() - start;
            if (getenv("VERIFY")) {
                TSTree *fresh = ts_parser_parse_string(parser, NULL, src, size);
                same = equal(ts_tree_root_node(next), ts_tree_root_node(fresh));
                mismatch |= !same;
                ts_tree_delete(fresh);
            }
            ts_tree_delete(next);
        }
        printf("%d %ld %d %.6f %.6f %d %s\n", pos, size, error, full, edit, same, path);
        ts_tree_delete(tree);
        free(src);
    }
    if (replay && fgets(line, sizeof(line), replay)) return 1;
    if (replay) fclose(replay);
    ts_parser_delete(parser);
    return mismatch ? 2 : 0;
}
