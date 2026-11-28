# Q-CT-03: every DTO and enum is a named schema under components.schemas.
# Prints the path of each inline schema; empty output means the check passes.
# Exception: an inline object whose properties are all $ref (or arrays of $ref)
# only composes named schemas, like the @ApiEnvelope `{ data: $ref }` member.
# Inline enums always fail.
def ref_only: has("$ref") or (.type == "array" and (.items | has("$ref")));
. as $doc
| [paths(type == "object" and (has("enum") or has("properties")))
   | select((length == 3 and .[0] == "components" and .[1] == "schemas") | not)
   | select(. as $p | $doc | getpath($p)
       | (has("enum") | not) and ((.properties // {}) | to_entries | all(.value | ref_only)) | not)
   | map(tostring) | join("/")]
| .[]
