#!/bin/bash
cd /home/user/Doubao/chats/38457481000951042/fps-demo
for i in $(seq 1 170); do
  R=$(curl -s -X POST https://github.com/login/oauth/access_token -H "Accept: application/json" -d "client_id=178c6fc778ccc68e1d6a&device_code=7d89821cb32e57f27a99613f11f2316777636037&grant_type=urn:ietf:params:oauth:grant-type:device_code")
  T=$(echo "$R" | python3 -c "import sys,json;print(json.load(sys.stdin).get('access_token',''))" 2>/dev/null)
  if [ -n "$T" ]; then echo "$T" > .push_tmp/token.txt; echo "OK" >> .push_tmp/poll.log; exit 0; fi
  echo "wait $i" >> .push_tmp/poll.log
  sleep 5
done
