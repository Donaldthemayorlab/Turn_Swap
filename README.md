# Turn Swap

Members of a savings circle (ajo, esusu, adashe) can swap payout months without saying why they need the money.

Each member ranks the months in private. Ordinary code then finds swaps that leave nobody worse off than the order they have now. A swap only counts when everyone in it says yes. An assistant on the page can turn "my rent is due in May" into a ranking, find the swaps, and send your yes or no after you confirm.

The front page opens on a sample circle that lives in the visitor's browser. For a real circle, one person fills in `start.html` and sends the others one link. Each member opens it on their own phone, and a small server keeps the rankings apart.

## Who can see what

- A ranking goes from the member's phone to the server and back to that phone only. The server deletes all rankings once the order is final.
- The circle sees who has ranked, and which swaps are waiting, agreed or off. It isn't told who said no.
- The first phone that picks a name keeps it, with a random key. The server stores only a fingerprint of the key.
- The person who started the circle can go ahead without members who haven't ranked, and those members keep their months. They can also free a name, which deletes its ranking, or delete the whole circle. They can't see rankings.
- The chat and the AI key go from the visitor's browser straight to their AI provider, never to this server.

## Check it

From a copy of https://github.com/cognizant-ai-labs/agentic-web, with Node.js 22 or newer and Chrome:

    node conformance/check_site.mjs https://YOUR-NAME.github.io/turn-swap/

To test the rules, the swap method and the server, run this in this folder:

    node --test "tests/*.test.mjs"

## Change it

| File | What it holds |
| --- | --- |
| `js/circle-rules.js` | The rules of a circle, for the sample and for the server |
| `js/swap-rings.js` | The swap method ("top trading cycles", Shapley and Scarf, 1974) |
| `js/rank-by-need.js` | How "I need it by May" becomes a ranking |
| `js/circle-data.js` | The sample members, months, amounts and rankings |
| `js/app.js` | The front page: what it shows, and what its buttons and the assistant do |
| `js/start.js` | The form that starts a real circle |
| `js/sample-circle.js`, `js/shared-circle.js` | Where a circle is kept: in this tab, or on the server |
| `server/worker.js`, `wrangler.jsonc` | The server for real circles, and how Cloudflare runs it |
| `js/server-address.js` | The server's address. While it is empty, the site only offers the sample |
| `js/free-models.js` | What the chat does when a free AI model is full |
| `site-actions.js` | What the assistant is allowed to do on the page |
| `turn_swap.hocon` | The two agents and their instructions |
| `agent-manifest.json` | The public description other sites and the judges' check read |

After you change `turn_swap.hocon` or `agent-manifest.json`, build again from the agentic-web copy:

    node skills/agentify-website/scripts/build_network.mjs PATH/TO/turn-swap/turn_swap.hocon --manifest PATH/TO/turn-swap/agent-manifest.json

Don't edit `turn_swap.network.json`, `agent-mcp.json`, `.well-known/`, `bridge/` or `runtime/` by hand.

## Run the server

In Cloudflare, create a Worker from this GitHub repository and keep the deploy command `npx wrangler deploy`. Cloudflare then deploys `server/worker.js` after every push to `main`. Put the Worker's address in `js/server-address.js`. If your site has another address, change `SITE_ORIGINS` in `wrangler.jsonc`, because the server only answers the sites listed there.

## Credits

`runtime/`, `bridge/` and parts of `site.js` and `styles.css` come from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), under the Apache License 2.0 (`LICENSE`). The Bitter typeface is under the SIL Open Font License (`fonts/Bitter-OFL.txt`).
