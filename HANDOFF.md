# White Elephant 2026: build handoff

Build a White Elephant site and live game for the Webflow SE team holiday party (Thursday, Dec 17, 2026, on Zoom).

Source design (Claude Design canvas): https://claude.ai/artifact/37M2MrJo6uCkmomNtbcQtQ
Design system: Webflow Brand Design System v0.3.18, https://claude.ai/code/artifact/3dfc37ba-ea95-4dec-97c8-60981a7ef674

## What's in this bundle

- `design/Main.dc.html`: landing page (hero, how it works, rules, CTA, footer)
- `design/Register.dc.html`: registration and gift form with the board preview
- `design/Game.dc.html`: the game board, 1440x900, made for a Zoom screen share
- `design/Admin.dc.html`: game admin (games by year, start game, settings, roster)
- `game-logic.js`: the game rules as a pure state machine, tested in the design

The `.dc.html` files are Claude Design markup. Treat them as the visual spec: copy the layout, copy text, colors, and SVG illustrations. Rebuild `{{holes}}`, `<sc-for>`, and `<sc-if>` as CMS bindings or app state. `x-import` tags are design-system components (Button, Tag, Icon).

## Platform (Webflow paved path)

- Marketing pages (landing, register): Webflow site.
- Game, admin, and data: Webflow Cloud app inside Webflow Inside, Okta-gated.
- Identity: Okta SSO. Do not build email-only auth. Restrict to webflow.com through Okta.
- Code lives in the webflow or webflow-it GitHub org.

## Data model

- Game: year, name, date, spend limit (USD, default 25), status (registration, live, done), turn order (set at start), game state JSON.
- Player: game, Okta user id, email, display name.
- Gift: game, player, title, source URL, resolved image URL, price confirmed (bool).

One gift per player per game. A player edits their gift until the game status changes to live.

## Game rules (implemented in game-logic.js)

1. On start: lock gifts, shuffle the player order, create state with `fresh()`.
2. Player 1 opens a wrapped gift.
3. Each later player opens a wrapped gift or steals an opened one.
4. A player whose gift is stolen goes again at once. They can open, or steal a different gift.
5. A player can't steal back the gift stolen from them on the prior turn (`blocked`).
6. A gift freezes after its third steal and stays with its holder.
7. After every player has had a turn, Player 1 gets a final turn: swap with any holder of an unfrozen gift, or keep (`keep()`).
8. Rule choices made in the design: the final swap counts as a steal, and Player 1 can't take a frozen gift.

Keep a history stack of states so the admin can undo the last move.

## Board behavior

- The admin drives the board on one screen. Players call their moves on Zoom.
- Wrapped gifts show a number tag. Opened gifts show the image, title, holder, steal pips (3), and a status chip: Steal, Frozen, Can't steal back, Swap, Kept.
- The header shows who is up, a hint line, the turn count, and the number of gifts opened.
- The sidebar shows the turn order (current player highlighted) and the last 5 moves.

## Gift images

People will paste product page URLs as well as image URLs, and many retailers block hotlinking. Resolve each URL on the server: if it isn't an image, read the page's `og:image`. Cache the result in Webflow Cloud and serve it from there. Show the image placeholder if this fails.

## Admin needs not drawn yet

- Skip player (for a no-show on Zoom).
- Block Start game until every player has a gift.
- Remove player.

## Visual tokens

- Fonts: WF Visual Sans (variable), `--font-primary`. Headings weight 600, body 400 at 1.6 line height.
- Night ground: `--wf-blue-900` #001535. Primary: `--wf-blue` #146EF5. Darker blue #0055D4. Tints #3B89FF, #6CA7FF, #CEE2FF.
- Warm accent (flames, scarf, mittens, one wrap color): `--wf-orange` #FF6B00, #FFAE13, #FFEFD0. Cocoa #662B00.
- Ink #080808, gray ramp, hairline #E0E0E0. Radii 4, 8, and 16 px. Spacing scale 4 to 128 px.
- Motion: snowfall (linear fall with a slight drift, 9 to 20 s per flake), steam, flame flicker, mitten sway, bow wiggle on wrapped gifts, flip-in reveal on open. UI easing `--ease-out`, 120 to 200 ms. Respect `prefers-reduced-motion`.

## Placeholder content to replace

[Time] on the landing and register pages. The sample gifts and player names on the board and roster.

## Review before launch

The audience is internal, but get a human review of copy, access, and data handling before sharing the link.
