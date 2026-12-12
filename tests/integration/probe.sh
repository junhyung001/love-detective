# A transport probe only. No room, turn, matching or result code.
key="harness:probe:$(cat /proc/sys/kernel/random/uuid)"
export key
test "$(redis-cli --raw ping)" = PONG
seq 100 | xargs -P 10 -n 1 sh -ec '
  redis-cli -e EVAL "local value=redis.call(\"INCR\", KEYS[1]); redis.call(\"EXPIRE\", KEYS[1], 120); return value" 1 "$key" >/dev/null
'
test "$(redis-cli --raw GET "$key")" = 100
echo "Redis Lua: 100 atomic increments with 10 workers OK"
