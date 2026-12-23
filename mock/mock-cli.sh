#!/bin/sh
# Mock AI CLI for smoke-testing the group chat without real accounts.
# Usage: mock-cli.sh <DisplayName> <prompt>
# Prints a canned reply that echoes the last transcript line from the prompt,
# proving the server passed the conversation through.
name="$1"
prompt="$2"
last_line=$(printf '%s\n' "$prompt" | grep -E '^[^ ].*: ' | tail -n 1)
printf '[mock %s] 안녕! 마지막 메시지를 받았어: %s\n' "$name" "$last_line"
