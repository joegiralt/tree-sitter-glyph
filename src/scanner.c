// External scanner for tree-sitter-glyph
// Handles: nested block comments, doc comments, triple-quoted strings,
// and string interpolation (f"...{expr}...")

#include "tree_sitter/parser.h"
#include <string.h>

enum TokenType {
  COMMENT,
  DOC_COMMENT,
  MULTILINE_STRING,
  INTERPOLATED_STRING_START,
  INTERPOLATED_STRING_CONTENT,
  INTERPOLATED_STRING_END,
  INTERPOLATION_START,
  INTERPOLATION_END,
};

// Scanner state persisted across calls
typedef struct {
  uint8_t interp_brace_depth;
  bool in_interpolated_string;
} Scanner;

void *tree_sitter_glyph_external_scanner_create(void) {
  Scanner *scanner = calloc(1, sizeof(Scanner));
  return scanner;
}

void tree_sitter_glyph_external_scanner_destroy(void *payload) {
  free(payload);
}

unsigned tree_sitter_glyph_external_scanner_serialize(void *payload, char *buffer) {
  Scanner *scanner = (Scanner *)payload;
  buffer[0] = scanner->interp_brace_depth;
  buffer[1] = scanner->in_interpolated_string ? 1 : 0;
  return 2;
}

void tree_sitter_glyph_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  Scanner *scanner = (Scanner *)payload;
  if (length >= 2) {
    scanner->interp_brace_depth = buffer[0];
    scanner->in_interpolated_string = buffer[1] != 0;
  } else {
    scanner->interp_brace_depth = 0;
    scanner->in_interpolated_string = false;
  }
}

static void advance(TSLexer *lexer) {
  lexer->advance(lexer, false);
}

static void skip_ws(TSLexer *lexer) {
  lexer->advance(lexer, true);
}

// Scan a (possibly nested) block comment: (* ... *)
// Returns true if a complete comment was scanned.
// Sets result_type to COMMENT or DOC_COMMENT.
static bool scan_block_comment(TSLexer *lexer, enum TokenType *result_type) {
  // We've already seen '(' — check for '*'
  if (lexer->lookahead != '*') return false;
  advance(lexer); // consume '*'

  // Check if this is a doc comment: (** but not (**) which is empty)
  bool is_doc = false;
  if (lexer->lookahead == '*') {
    is_doc = true;
    // Don't advance yet — could be end marker (**)
  }

  int depth = 1;
  while (depth > 0 && !lexer->eof(lexer)) {
    if (lexer->lookahead == '(') {
      advance(lexer);
      if (lexer->lookahead == '*') {
        advance(lexer);
        depth++;
      }
    } else if (lexer->lookahead == '*') {
      advance(lexer);
      if (lexer->lookahead == ')') {
        advance(lexer);
        depth--;
      }
    } else {
      advance(lexer);
    }
  }

  *result_type = is_doc ? DOC_COMMENT : COMMENT;
  return depth == 0;
}

// Scan a triple-quoted string: """..."""
static bool scan_triple_string(TSLexer *lexer) {
  // We've seen the first '"' — check for two more
  if (lexer->lookahead != '"') return false;
  advance(lexer); // second "
  if (lexer->lookahead != '"') return false;
  advance(lexer); // third " — opening """ consumed

  // Scan until closing """
  int quote_count = 0;
  while (!lexer->eof(lexer)) {
    if (lexer->lookahead == '"') {
      quote_count++;
      advance(lexer);
      if (quote_count >= 3) {
        return true;
      }
    } else {
      quote_count = 0;
      advance(lexer);
    }
  }
  return false;
}

// Scan interpolated string start: f"
static bool scan_interpolated_string_start(TSLexer *lexer, Scanner *scanner) {
  // We've seen 'f' — check for '"'
  if (lexer->lookahead != '"') return false;
  advance(lexer); // consume '"'
  scanner->in_interpolated_string = true;
  scanner->interp_brace_depth = 0;
  return true;
}

// Scan interpolated string content (text between interpolations)
static bool scan_interpolated_string_content(TSLexer *lexer, Scanner *scanner) {
  if (!scanner->in_interpolated_string) return false;

  bool has_content = false;
  while (!lexer->eof(lexer)) {
    if (lexer->lookahead == '"') {
      // End of string — don't consume, let _end handle it
      break;
    } else if (lexer->lookahead == '{') {
      // Start of interpolation — don't consume
      break;
    } else if (lexer->lookahead == '\\') {
      advance(lexer); // backslash
      if (!lexer->eof(lexer)) advance(lexer); // escaped char
      has_content = true;
    } else {
      advance(lexer);
      has_content = true;
    }
  }
  return has_content;
}

// Scan interpolated string end: closing "
static bool scan_interpolated_string_end(TSLexer *lexer, Scanner *scanner) {
  if (!scanner->in_interpolated_string) return false;
  if (lexer->lookahead != '"') return false;
  advance(lexer);
  scanner->in_interpolated_string = false;
  return true;
}

// Scan interpolation start: { inside f"..."
static bool scan_interpolation_start(TSLexer *lexer, Scanner *scanner) {
  if (!scanner->in_interpolated_string) return false;
  if (lexer->lookahead != '{') return false;
  advance(lexer);
  scanner->interp_brace_depth = 1;
  return true;
}

// Scan interpolation end: } that closes the interpolation
static bool scan_interpolation_end(TSLexer *lexer, Scanner *scanner) {
  if (!scanner->in_interpolated_string) return false;
  if (lexer->lookahead != '}') return false;
  if (scanner->interp_brace_depth != 1) return false;
  advance(lexer);
  scanner->interp_brace_depth = 0;
  return true;
}

bool tree_sitter_glyph_external_scanner_scan(
  void *payload,
  TSLexer *lexer,
  const bool *valid_symbols
) {
  Scanner *scanner = (Scanner *)payload;

  // Handle interpolation end first (highest priority when in interpolation)
  if (valid_symbols[INTERPOLATION_END] && scanner->in_interpolated_string) {
    if (scan_interpolation_end(lexer, scanner)) {
      lexer->result_symbol = INTERPOLATION_END;
      return true;
    }
  }

  // Handle interpolation start
  if (valid_symbols[INTERPOLATION_START] && scanner->in_interpolated_string) {
    if (scan_interpolation_start(lexer, scanner)) {
      lexer->result_symbol = INTERPOLATION_START;
      return true;
    }
  }

  // Handle interpolated string content
  if (valid_symbols[INTERPOLATED_STRING_CONTENT] && scanner->in_interpolated_string) {
    lexer->mark_end(lexer);
    if (scan_interpolated_string_content(lexer, scanner)) {
      lexer->mark_end(lexer);
      lexer->result_symbol = INTERPOLATED_STRING_CONTENT;
      return true;
    }
  }

  // Handle interpolated string end
  if (valid_symbols[INTERPOLATED_STRING_END] && scanner->in_interpolated_string) {
    if (scan_interpolated_string_end(lexer, scanner)) {
      lexer->result_symbol = INTERPOLATED_STRING_END;
      return true;
    }
  }

  // Skip whitespace for comment/string detection
  while (lexer->lookahead == ' ' || lexer->lookahead == '\t' ||
         lexer->lookahead == '\r' || lexer->lookahead == '\n') {
    skip_ws(lexer);
  }

  // Block comments: (* ... *)
  if (valid_symbols[COMMENT] || valid_symbols[DOC_COMMENT]) {
    if (lexer->lookahead == '(') {
      lexer->mark_end(lexer);
      advance(lexer);
      enum TokenType result_type;
      if (scan_block_comment(lexer, &result_type)) {
        lexer->mark_end(lexer);
        if (valid_symbols[result_type]) {
          lexer->result_symbol = result_type;
          return true;
        }
        // If doc_comment not valid but comment is, fall back
        if (result_type == DOC_COMMENT && valid_symbols[COMMENT]) {
          lexer->result_symbol = COMMENT;
          return true;
        }
      }
    }
  }

  // Triple-quoted string: """..."""
  if (valid_symbols[MULTILINE_STRING]) {
    if (lexer->lookahead == '"') {
      lexer->mark_end(lexer);
      advance(lexer);
      if (scan_triple_string(lexer)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = MULTILINE_STRING;
        return true;
      }
    }
  }

  // Interpolated string start: f"..."
  if (valid_symbols[INTERPOLATED_STRING_START]) {
    if (lexer->lookahead == 'f') {
      lexer->mark_end(lexer);
      advance(lexer);
      if (scan_interpolated_string_start(lexer, scanner)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = INTERPOLATED_STRING_START;
        return true;
      }
    }
  }

  return false;
}
