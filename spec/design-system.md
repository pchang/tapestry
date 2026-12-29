# Design System Spec

Version 1.37. December 29, 2026. Applies to: Ontology-Driven AI Platform Prompt Specification v0.105, sections 3.6, 3.7, 5.1, 5.4 and 7.

This spec chooses the design system for the platform and defines how agents read it. It is platform-level and domain-free.

---

## 1. Decision

The platform uses **PatternFly** (Red Hat's open source design system), version 6.

| Requirement | How PatternFly meets it |
|---|---|
| Free | MIT license for all packages, including tokens, icons, tables, charts and the chatbot extension. No account or sign-in. |
| Atomic to organism coverage | Tokens, base components, composite components, extensions and layouts (mapped in section 3). |
| Page layouts and patterns | A Page template, seven layout primitives and documented patterns such as dashboard, primary-detail, card view, filters and bulk selection. |
| Built for data-dense enterprise work | Its home is enterprise and operations software: tables, filters, status, wizards and detail drawers. That matches the life sciences domains. |
| AI-readable | An official MCP server (`@patternfly/patternfly-mcp`, MIT) exposes the docs and guidelines to coding agents. Components are typed React, so props can be read as schemas. Tokens ship as data. |
| Conversational mode | An official chatbot extension (`@patternfly/chatbot`) supplies chat components, so chat is one mode inside the same system (platform spec 3.6). |

### Visual style

The platform uses PatternFly's default visual style, with four changes: the typeface, the surfaces, the brand color and a little more room inside containers. There is no custom theme beyond these. Light and dark modes come from PatternFly, and both are supported from the start (section 4.2). The product name and the logo are set in configuration.

- **Typeface.** Inter, for headings and body alike, in place of Red Hat Display and Red Hat Text. It is set only through PatternFly's two font-family tokens, `--pf-t--global--font--family--heading` and `--pf-t--global--font--family--body`, so every component follows. Sizes, weights and line heights stay PatternFly's. Code keeps Red Hat Mono.
- Inter is bundled with the platform, the Latin and Latin Extended sets in the four weights PatternFly uses (400, 500, 600 and 700). It is never loaded from a font service, so the platform makes no outside requests and previews work offline. Inter is under the SIL Open Font License.
- **Brands.** A brand is a product name, a logo and a brand color. The design system holds one, the platform's own: **Pablo** (`pablo`), the product name Pablo, its portrait mark (4.1, Brand logo) and magenta, #D6006F, for the Studio and every world with no look of its own. A world's own brand is a look it carries (platform spec 3.1, Namespace; Variations, below), the same as a variation's, so no world's brand is held here or in the platform's code. The page reads the world's brand before anything else, so the sign-in page, the masthead, the chat and every control are in it from the first paint after loading.
- **Brand color.** The brand's color takes the place of PatternFly's blue wherever PatternFly uses its brand color: the primary button's fill, the secondary button's outline and text, links, selected and checked controls (check boxes, radios, switches, the current tab and sidebar item), the focus ring, and the brand border, such as a highlighted card. It is set only through PatternFly's own palette tokens for the brand, its subtle tints, links and the focus ring, so every component follows and no component is styled by hand. Their values are kept in the catalog (section 5), a palette for each brand, and the page selects the world's. Status colors stay PatternFly's: information stays blue, success green, warning yellow and danger red, so the brand never reads as a status. Visited links stay PatternFly's purple.
  - **Which step goes where.** Light mode: PatternFly's brand steps 100 to 500 are steps 100, the default (200), 300 (hover and clicked), 400 and 500; the subtle tints are subtle 100, subtle 200, step 100 and the default; links are the default, step 300 on hover and step 400; the focus ring is the default, then step 300. Dark mode takes lighter tints, as PatternFly's blue does there: its brand steps 100 to 300 are dark 100 (its default), dark 200 and dark 300; its subtle tints are dark subtle 100, dark subtle 200 and dark 100; links are dark 200, and dark 300 on hover; the focus ring is dark 100. Every value comes from the one color (Variations, below), so the ramps that follow are what derivation gives.
  - **Pablo's ramp.** From #D6006F. Light mode: #E93281, #D6006F (the default), #B8005F (hover and clicked), #99004E and #79003C; subtle #FFE7ED and #FFC9D8. Dark mode: #FF83AC (the default), #FFABC4 and #FFD0DD; subtle #550029 and #76003A. Hot pink itself, #FF1493, is 3.64:1 against white, under the 4.5:1 a link and white button text need, so the light default is the deeper #D6006F, and the bright pinks are dark mode's.
  - **Charts.** Charts that run a ramp, such as Where things stand's lifecycle bars (4.3, Home), take the brand's ramp in place of PatternFly's blue one, through PatternFly's chart green tokens, which the platform keeps as the brand's ramp. Light mode runs lightest first: dark 200, dark 100, step 100, the default and step 400. Dark mode, against its dark surface, runs darkest first, as PatternFly's ramps turn in dark mode: the default, step 100, dark 100, dark 200 and dark 300. Pablo's: #FFABC4, #FF83AC, #E93281, #D6006F, #99004E in light mode and #D6006F, #E93281, #FF83AC, #FFABC4, #FFD0DD in dark. The figures beside a chart still carry every value, so it is never read by color alone.
  - **Ask about this is in the brand color.** Where Ask's speech bubbles follow an object's actions, on a card, in the object panel's header and in a list's row, they are the way into the AI about that work, so the icon is in PatternFly's brand icon color, with its hover and clicked steps, setting it apart as the smart button after the plain method buttons. The masthead's Ask, and Ask in the bar above a list, about these or about the chosen, stay PatternFly's regular icon color, like the controls beside them, so each row reads as one set. The brand icon color holds 3:1 against its surface in both modes. When Ask is unavailable, as with more than ten chosen, it takes PatternFly's disabled color like any other button.
  - **Contrast.** Each brand's default holds WCAG AA (section 7) for the primary button, links and outlines. PatternFly's surfaces it meets are white and the secondary background (gray 10, #F2F2F2) in light mode, and the darkest surface (gray 95, #151515) and cards (gray 80, #292929) in dark, where the text PatternFly puts on brand fills is gray 90, #1F1F1F. Pablo's #D6006F is 5.14:1 against white and 4.59:1 against the secondary background, and white text on it is 5.14:1; in dark mode, #FF83AC is 7.91:1 against the darkest surface, and dark text on it is 7.14:1.
- **Variations.** A design system variation (platform spec 3.1, Namespace; Studio domain spec 1.1) is a look made in the Studio: the same components and the same rules as everything here, with five things chosen and nothing else.
  - **What it sets.** A brand: product name, logo and one brand color. A typeface for headings and body: Inter, or PatternFly's Red Hat Display and Red Hat Text, all bundled, through the two font-family tokens; code keeps Red Hat Mono. Corner radius: sharp, PatternFly's, or round, through PatternFly's border-radius tokens, at 0.5, 1 or 1.5 times PatternFly's. Density: compact, default or roomy, through the room inside containers (4.5), at 1, 1.1 or 1.25 times PatternFly's padding. Surfaces: translucent, as above, or solid, which are the opaque surfaces with the same edges and shadows. Per-component styling, colors beyond the brand color, spacing between things, motion and icons are not a variation's to set.
  - **The palette comes from the one color.** The chosen color is the light mode's default, brand step 200, as given. The other steps keep its hue and move in lightness, in OKLCH, so they look evenly spaced whatever the hue. Steps 300, 400 and 500 sit a fixed distance below the default's lightness, so hover is always a little darker than the color chosen; every other step sits at a fixed lightness, so the tints and all of dark mode read the same whatever color is chosen. Each step takes a fixed share of the color's chroma, and where that is not displayable in sRGB, its chroma is reduced only as far as it must be, its lightness and hue kept. The steps, as OKLCH lightness and share of chroma: step 100 at 0.626 and 0.97; step 300 at 0.060 below and 0.90; step 400 at 0.124 below and 0.78; step 500 at 0.194 below and 0.66; subtle 100 at 0.950 and 0.23; subtle 200 at 0.888 and 0.49; dark 100 at 0.760 and 1.09; dark 200 at 0.830 and 0.81; dark 300 at 0.902 and 0.50; dark subtle 100 at 0.292 and 0.54; dark subtle 200 at 0.366 and 0.70. They were fixed once, by deriving from #D6006F and #007B5F and fitting the result, by least squares in OKLab, to the ramps chosen by eye before variations existed; Pablo's is now itself derived, and its ramp above is what derivation gives. The tints keep the chosen hue, so Pablo's lightest pinks lean a little nearer red than the hand-picked ones did.
  - **Checked before it is kept.** Every pair named under Contrast is checked against WCAG AA: the default against white and against the secondary background, white text on the default, and a link on hover (step 300) against the secondary background, at 4.5:1; the brand icon color (the default) against the secondary background at 3:1; in dark mode, its default against the darkest surface and dark text on it, and a link (dark 200) and a link on hover (dark 300) against a card, at 4.5:1, and the brand icon (dark 200) against a card at 3:1. Each is checked against the darker of the light surfaces and the lighter of the dark ones, the harder case. A color any pair fails is refused, naming each pair it fails with its ratio, and the color nearest to it in lightness, of the same hue and chroma, that passes them all is offered. Because dark mode's steps sit at fixed lightness, a refusal is in practice always light mode's: the color is too light.
  - **A stylesheet, made ahead.** A variation becomes a stylesheet of token values only, for light and dark mode, generated when a project is published and when its preview opens, never in the page. The form's live preview is the one place values are set as the person chooses them, before saving, on the preview alone.
- **Card surface.** Three surfaces step evenly: the outer chrome (masthead and sidebar) on PatternFly's secondary background, the content area halfway between secondary and primary, and cards on primary. The content area has no border of its own. Every value is a PatternFly token or mixed from tokens, so dark mode follows: there the chrome is darkest and cards lightest.
- **Translucent surfaces.** Cards, the containers that float over the page (dialogs, menus, popovers and the object panel) and the sticky list bar are frosted glass: their surface at about three quarters opacity, with what lies behind blurred and slightly saturated, so they read as light layers over the page rather than flat boxes. The object panel is glass of the content area's own surface, so cards stand on it as they do on the page; it is read at length and lies over the list, so its blur is twice as wide, and what lies behind tints it without forming shapes behind the text. Each has a hairline edge a little brighter than its surface and a faint highlight along its top, which shows the edge of the glass, and a soft shadow: the 1px card shadow at half PatternFly's small blur and half its opacity, and below it a wide, faint shadow that lifts it off the page. Behind them, the content area is its plain surface, with no wash or gradient. The geometry stays PatternFly's: the same radii and the same spacing between things.
  - **Legibility first.** Text sits on the surface at the same contrast as before, because the glass is mostly opaque over the plain content surface. In dark mode the edge and highlight are light on dark.
  - **Where it cannot be seen through.** A browser without backdrop blur, and a person who asks for reduced transparency, get the opaque surfaces with the same edges and shadows.
  - Edges and highlights are mixed from PatternFly's tokens, like every other value.
- **The chat panel follows the same style** (4.1, Ask), so chat reads as a mode of the same product, not a separate one. The panel is chrome. Its header lines up with the masthead: the same height and padding, the title in the logo's size and weight, and plain icon buttons like the masthead's, with no divider. The conversation and the message bar sit on the content surface, inset from the panel's edges as the content area is from the page's, with the same rounding; on phones, as the content area does there, it runs to the edges. Cards, such as prompts and cited objects, are on the card surface with the card shadow, and so are the person's own messages: no brand-colored fills. The welcome's greeting is set as a page's main heading and its line as body text, as on To do. The message bar is a field like any other, with PatternFly's small rounding and default border, and the footnote is small, subtle text. The panel has no border or shadow of its own: the surfaces set it apart.

### Packages

| Package | Purpose | Version at decision |
|---|---|---|
| `@patternfly/react-core` | Base components and layouts | 6.7.0 |
| `@patternfly/react-table` | Tables | 6.7.0 |
| `@patternfly/react-tokens` | Design tokens as data | 6.7.0 |
| `@patternfly/react-icons` | Icons | 6.7.0 |
| `@patternfly/react-charts` | Charts | 8.7.0 |
| `@patternfly/react-component-groups` | Higher-level composites | 6.7.0 |
| `@patternfly/chatbot` | Conversational components | 6.9.0 |
| `@patternfly/patternfly-mcp` | Docs for coding agents (development time only) | 2.5.0 |
| `@fontsource/inter` | The Inter typeface, bundled (see Visual style) | 5.3.0 |

### Alternatives considered

| System | Why not chosen |
|---|---|
| IBM Carbon | Equally comprehensive and Apache-2.0. Its official MCP server is a hosted preview behind an IBMid sign-in and IBM Terms of Use. The stronger second choice. |
| Material Design 3 | Free and token-rich, but thin on enterprise data patterns. |
| GOV.UK, USWDS | Excellent pattern guidance, but built for public services, not data-dense expert tools. |
| Atlassian, Shopify Polaris | License terms tie use to their own ecosystems. |

---

## 2. Two Ways Agents Read the Design System

1. **Development time.** Coding agents (Claude Code) use the PatternFly MCP server to look up components, props, guidelines and accessibility rules while building the platform. It is configured in `.mcp.json` at the repo root.
2. **Run time.** The Compose agent does not browse docs. It reads a curated, machine-readable catalog checked into the PatternFly pack, `packs/patternfly/catalog/` (section 5). The catalog is a subset of PatternFly, organized by atomic level, with the rules for when to use each piece. This keeps generation fast, bounded and repeatable.

The run-time catalog is part of the asset, like the specs. It is kept, versioned and improved. The renderer that draws it is built from the specs and changes when they do.

---

## 3. Atomic Mapping

PatternFly does not use atomic design terms. The platform maps it to them so agents can compose from small to large.

| Level | Meaning here | PatternFly building blocks |
|---|---|---|
| Tokens | Color, spacing, type, radius, motion, light and dark | `@patternfly/react-tokens` |
| Atoms | One element, one job | Button, Label, Badge, Icon, Text input, Checkbox, Radio, Switch, Spinner, Tooltip, Divider, Avatar, Title, Content |
| Molecules | A few atoms working as one control | Form group, Expandable section, Search input, Select, Dropdown, Menu, Text input group, Alert, Description list, Progress, Breadcrumb, Label group, Popover, Clipboard copy |
| Organisms | A self-contained section of a page | Card, Table, Toolbar, Form, Modal, Drawer, Wizard, Tabs, Data list, Navigation, Masthead, Empty state, Notification drawer, Charts, Chatbot |
| Layouts | How organisms are arranged | Bullseye, Flex, Gallery, Grid, Level, Split, Stack |
| Templates | A whole page frame | Page (masthead, sidebar navigation, main area, optional drawer) |
| Patterns | A proven arrangement for a kind of task | Dashboard, Primary-detail, Card view, Filters, Bulk selection, plus wizard, form and empty-state guidance |

---

## 4. Responsive Design

Every token, component, organism, layout, template and pattern works at every width from 320 CSS pixels (a small phone) up. Responsiveness is part of each catalog entry, not a later pass.

- **Breakpoints** are PatternFly's: sm 576px, md 768px, lg 992px, xl 1200px, 2xl 1450px. No custom breakpoints.
- **Mobile first.** The default layout is the smallest. Larger breakpoints add to it.
- **No horizontal page scrolling** at any width. Wide content, such as tables and charts, scrolls inside its own container or changes form, for example a table becoming a list of cards.
- **Target size.** Every interactive target meets WCAG 2.2 AA target size.
- **Declared behavior.** Each entry in `components.json` and `patterns.json` records how it behaves at each breakpoint.
- **Tested.** Each entry is tested at 320px, at md and at xl, in light and dark mode.

### 4.1 Chrome

The masthead and the sidebar of the Page template are the platform chrome. Their structure is the same in every domain; the sidebar's content is generated for each person.

| Position | Content |
|---|---|
| Masthead, left | A menu button that opens and closes the sidebar, then the logo, which links to Home: the brand's own logo, one image file set in configuration (see Brand logo, below); where none is configured, or its file cannot be loaded, the product name as text |
| Masthead, right | Ask, notifications, settings and profile, as icon buttons with accessible names |
| Sidebar | Home, then the object world of the person's work: their object types with a count, as one flat list in alphabetical order, with no domain headings (platform spec section 5.1). Each type opens a list of its objects |

The menu button is PatternFly's page toggle button, drawn as two lines rather than PatternFly's hamburger and arrow. While the sidebar is open the lines turn into an X, and back as it closes, timed by PatternFly's motion tokens for icons. With reduced motion asked for, the icon changes without moving. Its accessible name stays Navigation, and its expanded state says whether the sidebar is open.

All masthead items stay visible at every width, on one row with the logo, centered on the same line as the menu button. The product name is the brand's (section 1, Brands). On a phone, where the actions leave little room, a name of more than one word, such as "Northwind Portal", wraps onto a second line, "Northwind" over "Portal", before it is ever cut short with an ellipsis.

**Brand logo.** The masthead shows the brand's logo in place of the product name as text, as one image. The browser tab is titled with the product name the page is shown as, the brand's or the look's, never a fixed label.

- **Pablo's is its portrait mark,** a drawing of a face in black line and halftone, in a white circle: the drawing supplied for the brand, masked to a circle and kept as one PNG, 192px square with the outside of the circle transparent, so it is sharp at three times the lockup's height. It fills the lockup's height, 24px on phones and 32px from md up, and shows no words. The white circle holds against the masthead in both modes, so one file serves light and dark. It is the platform's own, kept in `public/brand/`.
- **A world's is its look's,** one SVG given with the look, and optionally a copy for dark mode (`p:darkLogo`), each checked as a look's logo is and shown as given, never redrawn, retyped, recolored or stretched. A world whose brand has an approved logo file gives that file, its paths kept exactly as supplied. A look with no logo shows its product name as text.
- **Configuration.** The platform's own files and the logo link's name are set in `src/config/product.ts`; a world's are its look's.
- **Lockup.** One image, centered on the menu button's line. It is sized by height, 24px on phones and 32px from md up, or a share of that where the brand sets its logo smaller, so its proportions never change, and where the masthead has less room, as on a 320px phone, it scales down to fit, never wrapping, clipping or pushing the actions. Both copies are decorative, with an empty alternative text; the link around them is named in configuration, beginning with the words the logo shows, or the product name where it shows none, so the name never depends on which copy is showing and a voice user can say what they see. For Pablo it is "Pablo"; a look's is its product name, so a look whose logo shows a company's name before the product's gives a product name that begins with it.
- **Light and dark.** The logo may be supplied in two colors: the brand's own, for light mode, and a reversed copy, the same paths in white, for dark mode, shown in dark mode. A logo whose color is under 4.5:1 on the dark masthead needs the white copy. With only one file configured, it shows in both modes, so it must hold its contrast on the masthead's surface in both.
- **Falls back, never breaks.** If the file cannot be loaded, the logo is replaced by the product name as text (4.1), so the masthead never shows a broken image. The sign-in page and the chat keep the product name as text.

The sidebar is open beside the content from xl up. Below xl it is a drawer over the content, opened with the menu button and closed when a destination is chosen.

**Ask.** A chat button, a pair of speech bubbles (PatternFly's comments icon) named "Ask", sits in the masthead immediately left of the icon buttons, at every width. It opens the chat panel: a conversation with the platform, for a search or a question (platform spec 5.2, Asking a question). It replaces a search field in the masthead, and in time it is where agentic sessions start.

- **The panel** is PatternFly's chatbot (`@patternfly/chatbot`). From lg up it is docked at the right, the full height of the window, and the page moves left to make room, so the person works beside it: an object opened from the chat opens in the object panel next to it. Below lg it is docked over the page, and below md it fills the screen; there, opening an object closes the chat, keeping the conversation, so the object can be read.
- **Header:** the title "Ask", a New conversation button, Minimize and Close. Escape closes it too, and focus returns to the Ask button.
- **Setting a conversation aside.** Ask about this is a smart button that starts a piece of work, so a conversation is set aside like a process: Minimize, a minus icon named "Minimize", immediately left of Close as on every process (5.1), sends the conversation in front to the process dock and closes the chat. Opening the chat again starts a new conversation. A conversation not yet begun has nothing to keep, so Minimize then simply closes the chat. Several conversations may wait at once. Restoring one opens the chat on it; a begun conversation in front goes to the dock in its place. A process in front is not touched: the chat is a panel beside the work, not a process, so the two are in front together. Choosing a set-aside conversation from the history restores it too. A set-aside conversation is the person's own and kept for the session only, like the history: it is not kept on the device, so after a reload it is in neither (platform spec 9).
- **Before the first message,** a welcome of its own, not To do's greeting: the title "Search or ask anything" and the line "Find objects, or ask about the work you may see.", with three prompts that work in any domain: "What needs me first today?", "What is overdue or due this week?" and "Summarize the work waiting for me." Choosing one sends it.
- **Ask about this.** Every object can start a conversation about itself, so the person never has to describe it (platform spec 5.2, About an object). The entry point is the same speech bubbles, named "Ask about" and the identifier. **Anticipation first:** the method buttons are what the platform anticipates the person wants to do, so they come first; Ask follows them, as the free-text way forward when the anticipation misses.
  - on an object's card, last in the row of its method buttons; a card with no method buttons has it alone at the foot of its body;
  - on a list's row, last among its actions, after the raised method and its … menu, at the right end of the actions column, so the Ask buttons line up down the list;
  - in the object panel's header, last in the row of the methods the person can run on it now, as on its card, or alone where the methods would be when there are none.
  - in an object list's bar, while objects are chosen, last after the set and batch actions, named "Ask about the" and how many are chosen, such as "Ask about the 3 selected" (4.3).

  It opens the chat on a new conversation about the object, keeping the one before in the history. The object leads the conversation as a card like an object list's: its identifier and type in small text, its title, which opens it, its state, and the methods the person can run on it now as buttons, which run as they do anywhere. The welcome becomes "Ask about" and the identifier, with the title as its line, and three prompts about it: "Summarize" it, "What can I do next on" it, "and why?", and "What is" it "linked to?". The message bar reads "Ask about" and the identifier. Every question in the conversation is about it, until New conversation.

  **About the chosen.** From the list bar, the conversation is about every chosen object, up to ten, the most a question can be asked from (platform spec 5.2, About an object); with more chosen, the button is unavailable but still focusable, and its tooltip says "Choose ten or fewer to ask about them." The objects lead the conversation as a stack of compact cards, each its identifier and type in small text and its title, which opens it, without state or methods: the list shows its state, and its batch actions run on them. Up to three show whole; more scroll within themselves so the welcome and its prompts stay in view. The welcome becomes "Ask about these" and how many, such as "Ask about these 3", with their identifiers as its line, and three prompts about them: "Summarize these 3", "How do they differ?" and "What can I do next on them, and why?". The message bar reads "Ask about these 3". The history names the conversation by its identifiers, such as "SSC-1, SSC-3". Every question in it is about all of them, until New conversation.
- **The message bar** at the foot, "Search or ask", sends on Enter or with its Send button. Under it, a footnote: "Answers come from what you may read. Check them before you act."
- **Messages.** The person's message on the right, named for them. The platform's reply, named for the product, shows a loading state until the gateway answers, then:
  - **An answer:** the model's text, then the objects it cites as sources, one under another with an object list's gutter, each like an object list's card: its identifier and type in small text, then its title, which opens the object; and in small text which model answered and how many objects it looked at.
  - **A question searched instead:** why, in the model's place ("No model is connected to answer questions, so the question was searched."), with the cause when a connected model failed (platform spec 3.4, When a model fails), then the best matches as sources, and "See all N on the search page", which opens the search page. With no match, it says so and suggests fewer words.
  - **A refusal or failure:** an inline danger alert with the gateway's reasons.
- **No zoom on focus.** On touch screens, phones zoom the page in when a field whose text is smaller than 16px takes focus, and the page then runs wider than the screen. So on touch screens every text field, the message bar and those in forms alike, uses the large body size (`--pf-t--global--font--size--body--lg`, 16px). The viewport never blocks zoom: people can still pinch to zoom.
- **Conversations and their history.** Asking about an object always starts a new conversation, and so does New conversation; a conversation not yet begun is reused rather than kept empty. Earlier conversations are kept, newest first, in the chat's history, PatternFly's conversation history drawer, opened from a Conversations button at the start of the header. Each is named for its object, its identifier and title, or for a general one, its first question, or "New conversation" until one is asked. The history has New conversation and a search that narrows it by name. Choosing one restores it, its object's card read again, so its state and methods are current. The history belongs to the person: another person chosen in Profile sees only their own, and it is kept for the session, never stored on the device or the server (platform spec 9). The earlier turns of a conversation go with each question in it, so a follow-up such as "and which of those are overdue?" is understood (platform spec 5.2).
- **The search page** (`#/search/…`), opened from the chat, asks the gateway the same way and shows the answer, or who understood the query, "Understood by" the model or "Understood from the ontology", with why under it in small text when a connected model failed, unless the page already says so, then how, as labels such as "Type: Safety Case", "Seriousness: serious" and "Yours", then the results as cards like an object list: identifier, type, state, why it matched, and the methods the person can run now. With no match, it says so and suggests fewer words.

**Process dock.** Processes the person has set aside wait in a dock along the bottom of the page, the platform chrome's footer. It is shown only while there is something in it.

- The dock's heading, "Set aside", has the large spacer above it, more than the space below it, so it never crowds the dock's top edge.
- **Collapsing the dock.** The heading is the dock's toggle, PatternFly's Expandable section toggle, with its count, such as "Set aside (3)", and the toggle's chevron, so the dock can be collapsed to stay out of the way. The dock is at the foot of the page, so its chevron points the way it will move: down while it is open, since it collapses downward, and up while it is collapsed. Collapsed, only the heading shows, on a slim bar with the small spacer above and below it, and the count still says how much is waiting. Expanded, the entries show as below. Setting another process or conversation aside does not open a collapsed dock: the count rises, and the person opens it when they want it. The choice is kept on the device, like the list's cards or table, and the dock starts expanded.
- Each process is one entry: the method and the object, a small progress bar, and its progress in words, such as "2 of 3 fields", "Ready to sign", "Running, 40%" or "Draft ready". Choosing an entry brings the process back in front; the process in front, if any, goes into the dock. A process in a modal covers the page, dock included, so the person minimizes it before choosing another; a page process leaves the dock in reach.
- Each entry has a close button, named for the process. Closing ends it without committing anything; a background run keeps running, and an undecided draft stays undecided.
- **A set-aside conversation** (4.1, Ask) is an entry like a process's: "Ask:" and the conversation's name as in the history, such as "Ask: SC-003 · Liver injury on Velcorin", the Ask icon where a process has its progress bar, since a conversation has no fraction done, and in words: "Waiting for an answer" while a question is out, "Answer ready" when one arrived while it was set aside, or how many questions it holds. Its close button takes it out of the dock; the conversation stays in the history.
- The entries sit in one row that scrolls sideways inside the dock when they do not fit, so the page itself never scrolls sideways.
- The dock is kept on the device for each person, like the appearance setting, until each process is finished or closed, and moves to their user context when identity exists. A typed signature is never kept: signing always starts fresh. Set-aside conversations are the exception: kept for the session only.

Settings opens a menu. For now it holds one setting, Appearance (section 4.2).

Notifications opens the notification drawer, PatternFly's Notification drawer over the content. Its button is a plain icon button like Settings and Profile, with no frame; a badge on it shows the number of unread notifications, and its accessible name says how many are unread. The drawer lists the person's notifications, newest first, each with its status icon, title, whether it is Done or Needs you (5.1), what it is about, what clears it where it needs the person, and when it came. Choosing one marks it read, and Mark all read clears the count. On phones the drawer takes the full width. New notifications appear without a reload.

Profile opens a menu showing who the person is and every role they hold today, from their holdings in force (platform spec 3.3, Who changes access), each as its role or variant (platform spec 3.3, Many hats), and, where people sign in, the signed-in account and Sign out. A person acts with all their roles at once, so there is no role to choose. In development, in previews and in a demo deployment it also lists the graph's people, to act as any of them, labeled as a development or demo tool. The list is grouped by the work domain each person's first role is mainly in (platform spec 3.3), a group heading per domain, in alphabetical order with the platform's own domains, Access and Structure, last, then the people who hold no role today, under No role yet, and within a group by name, each person with their roles beneath, so a long list is scanned by domain. A divider separates the groups. Choosing another person opens their Home, whatever page was showing, since it may not apply to them; choosing the one already acted as changes nothing.

**Signing in.** Where the deployment connects sign-in (platform spec 3.4, Identity), a person who is not signed in sees PatternFly's Login page instead of the chrome: the product name, "Sign in to continue", and a primary button, "Sign in with Google", which goes to the provider. A refusal after signing in, such as an account the deployment does not allow, is an inline danger alert on the same page with the gateway's reason, and a Sign out link. When a session ends, the next request brings the person back to it.

### 4.3 To do and object lists

To do, the list of a type's objects and the search page are object lists (pattern `card-view`), composed as view specs and drawn by the renderer. Each shows its objects as cards or as a list, the person's choice. Each card leads with the object's title from the ontology as the card's heading, such as "Fever and cough; admitted to hospital with pneumonia". The identifier is not what a person reads first and takes no line of its own: it is a reference to cite or look up, so it is quiet, in small, subtle text, such as "AE-005". Above the title, on every card, the type's name, such as "Adverse Event", as small, plain text, not a link, so the kind of object is seen at a glance in any list, and the identifier on that same line, at its end. In a list as a table, the type has a column only when the list holds several types. Choosing a card anywhere, including its type's name, opens the object: nothing on a card but its buttons takes the person elsewhere. Then its state as labels, its deadline and urgency as status labels (a deadline to come as a warning, "Due", and one already past as a danger, "Overdue since"), and, on To do, the tasks waiting. Running a task from a card comes with the Compose step.

**Type links.** In the object panel's header, the type's name is a link to the list of every object of that type the person may read: the page the sidebar's entry for the type opens, which begins with Back to Home. It is how a person moves between one object and the objects like it, and back, by choosing one in the list. The link is quiet: the type's name in small text that underlines when pointed at or focused, so it never competes with the title. Following it closes the panel, so the list is seen and, on a phone, is not left hidden behind it. The link is only on an object's own page. Elsewhere the type's name is plain text, in a card or a table row: a card or a row stands for its object, so choosing it anywhere opens the object, and a link inside it to somewhere else would be confusing. Where a card or a row stands for the object in a comparison or a step of a batch, the identifier stays in front, since there the person chooses and speaks of objects by it.

- On a type's list, each card also shows the methods the person can run on the object now, as buttons under "You can:". This is how a person reaches on-demand methods, such as running an analysis, on objects that are not on To do.
- **Primary methods.** An object's method buttons follow one rule wherever they are: a card or a row on To do, a type's list, search, an answer or a metric's page, the object panel's header and its tabs, and the card that leads a conversation. What the object is waiting for from the person is primary and comes first: each open main action or, with none open, two or more other tasks waiting, which are equals (platform spec 5.1, To do). Every other method is a secondary button, a task waiting before the on-demand ones. So a method looks the same on the card and in the panel it opens.
- An object with a background run that has not ended shows a status label naming the method and saying it is running.
- **Counts name what they count.** A count of one type's objects uses the type's own name from the ontology, in running text: "12 patients", "1 safety case", "0 CAPAs". This applies wherever a count is shown or read out, such as under a type list's title and on the sidebar's counts for screen readers. Only a count across several types says "objects", or "items" on To do. A count standing alone as a line, such as under a list's title, on a metric's page or a search's, has no full stop: "8 data queries", "3 of 8 data queries". A list's title is the type's plural name from the ontology, such as Design Signals, whether or not the type is in the person's navigation; it never falls back to the type's address.

**The list bar** is a low, quiet Toolbar above the objects, after Gmail's: a selection control at its start, the actions for what is chosen beside it only while something is, and the view controls at its end. It stays in view while the list scrolls, on the surface it sits on: the content area's on a page, the object panel's in the panel, where it is clear until the list scrolls under it. Its shadow shows only once the list has scrolled under it; at the top of the list, unscrolled, the bar has no shadow. When the person may create objects of the listed type (platform spec 5.3, Creating and editing objects), the bar's end offers it before the view toggle, while nothing is chosen: New and the type, such as New Study Scenario, as a secondary button; in a tab of objects the object contains, Add and the type, creating the new object inside it. A list with no objects yet shows no bar, only New or Add, so the first object can be made. Its controls are quiet: plain icon and text buttons, and the Select and Done links.

- **Selection control.** PatternFly's bulk select: a checkbox split with a small menu.
  - The checkbox shows none, some or all of the listed objects chosen. Choosing it chooses every object when none is chosen, and none otherwise.
  - Beside it, how many are chosen, such as "3 selected".
  - Its menu offers Select all, with how many there are, and Select none.
- **Narrowing the list.** At the bar's end, directly before the toggle between Cards and List, while nothing is chosen, come two quiet controls side by side: Filter, then Ask about these. While objects are chosen they step aside, since the bar is then for acting on the choice.
  - **Filter** assembles itself from the listed objects (platform spec 5.2, Narrowing a list), so no type has filters designed for it, and every list with an object in it has one, in the same place. It is one button with a filter icon and the word "Filter", with how many values are chosen as a badge. It opens a menu with a group per attribute, headed by its name, each value a checkbox with how many listed objects have it, given the other attributes' choices. Values within an attribute widen the list; attributes narrow it together. The menu stays open while the person chooses, and scrolls within itself when long.
  - **Ask about these** is the Ask speech bubbles, scoped to this list: in place of a search field, one place to type a word or a whole question (platform spec 5.2, Within a list). At rest it is only the icon, named "Ask about these" and the type's plural name, such as "Ask about these safety cases", or "objects" when the list holds several types. Chosen, it opens in place, from the icon toward the bar's start, into a field of a fixed width, 20rem, or 17rem on phones, where it opens over Filter so the bar stays on one line, one line high, so it looks like a search field, with its name as the prompt text. The field grows downward, over the list and never pushing it, as the text gets longer, up to eight lines, then scrolls. The opening is timed by PatternFly's motion tokens; with reduced motion asked for, it opens at once.
  - Enter or its Send button asks; Shift and Enter starts a new line; Escape closes it, and so does leaving it empty, returning focus to the icon when it was closed from the keyboard. While it is worked on, the field shows a spinner in place of Send.
  - **What it is narrowed by** shows on a line of its own under the bar while anything narrows the list: how many are shown, such as "3 of 26 safety cases", then a label for each value chosen and for the question asked, each with a close button that takes it away, then Clear all. A question's answer follows it in a line or two, with what answered it, and each object found by a search says what matched. Once answered, the field folds back into its icon, so it never covers what was said. When a question finds nothing in the list, or asks for more, it says so, the list stays as it was, and the field opens with the question again, to be put another way. When the choices together leave nothing, it says that too.
  - Narrowing is of the list in front: it is cleared when the person goes to another list, and objects no longer shown are no longer chosen.
- **At its end,** a compact toggle between Cards and List, as icon buttons with those names. The choice is kept on the device and applies to every object list.
- **Cards.**
  - Before selecting, the bar's start holds one Select link, the word "Select". Choosing it starts select mode: each card shows its select control, and the bar shows the same selection control and batch actions as List, led by Stop selecting: a plain × icon button, named "Stop selecting" in its tooltip and to assistive technology, first in the bar, just before the selection control and its count, as in Google Drive's and Photos' selection bars. It ends select mode and clears the choice. It stays beside the count, where the eye already is, never across the bar, and as an icon before the selection control it is never read as one of the text actions after it; on a phone it stays first in the row. Select none clears the choice but keeps select mode, so the person can choose again. Once in select mode, Cards and List work the same way; List has no select mode, as in Gmail, so it needs no way out.
  - In select mode, each card shows a round select control at its top right: an empty circle, or a green check when chosen. It is a checkbox named "Select" and the object's title.
  - Choosing anywhere on a card, except its buttons, chooses it, rather than opening it. The card's title still opens the object.
  - A chosen card's border shows it is chosen, as well as its check.
- **List.** A table, PatternFly's Table. The selection control is always there.
  - Columns, in order: a checkbox, named "Select" and the row's title; Title, a button that opens the object, with the identifier after it on the same line in small, subtle text, so the identifier has no column of its own; Type, only when the list holds more than one type, each value plain text; Attention, the status labels (deadline, urgency and runs in progress), shown only when some listed object has one, and named so it never clashes with a state dimension named Status; then one column per state dimension the listed objects have, headed by the dimension's name, such as Workflow or Causality, with each value in plain text, and empty where the object's type has no such dimension; and last the row's actions.
  - The lifecycle dimension comes first among the state columns, then the rest by name.
  - Actions: a column pinned to the end of the row, behind a thin border, so it stays in view while a wide table scrolls under it; on phones, below md, it scrolls with the row, since pinned it would hide most of it. What the object is waiting for raised to the row (Primary methods, above), or else the first method available, and the rest in a "…" menu, named "More actions for" the object's identifier.
  - Cells keep their content on one line, with PatternFly's default, roomy cell padding, on the content area's white table surface. When the table is wider than the content area, it scrolls sideways inside itself; the page never does. It stays a table on phones.
- **Set actions.** Once objects are chosen, in either view, a thin divider follows the selection control. First come the set methods the selection qualifies for (platform spec 5.4, Acting on a set), each a plain text button named by the method, such as Compare study scenarios. A set action opens its archetype's pattern once for the selection as a whole, as a modal titled with the method and how many objects; a large modal for a comparison, so three or four cards fit side by side. In a comparison, the commit button names the decision, not the comparison already on the screen: where the method names its commit action (platform spec 5.4), it reads that word, such as "Select", unavailable until a choice and a reason are given, and then the word with the chosen object, such as "Select SSC-3". Choosing a set that does not qualify, such as one object or alternatives from different parents, offers no set action, and nothing explains why unless the person asks.
- **Batch actions.** After any set actions come the methods every chosen object has available that run for many (platform spec 5.4), as plain text buttons. The first three are shown; the rest are in a "…" menu named "More actions for the selected". When none applies to all of them, there are none and nothing says so: Ask about the chosen follows the divider alone.
  - A batch action opens its archetype's pattern once for all the chosen objects. The modal names the method and how many objects.
  - **Together** (every input shared, platform spec 5.4): the modal gives the inputs once, then previews each object, naming any the gateway would refuse with its reasons. Objects whose changes are the same are shown once, under all their identifiers.
  - **One after another** (some input about each object): a Wizard in the modal, one step per object named by its identifier, then Review. A step called "For all of them" comes first when there are shared inputs. Each object's step shows its title, its own inputs and its own preview, or why the gateway would refuse it; Next is enabled once its inputs are given, or straight away when it will be left out. Review lists every object with its own changes and the ones left out, and its button commits them, in order.
  - In either way, a new object a batch will create is named by its type, such as "a new Safety Case": each object is previewed alone, so its identifier is given only at commit.
  - Commit runs only the objects that would succeed, one commit each.
  - The outcome names each object, those changed and those refused, and the choice is cleared.
  - A batch is not set aside in the dock.
- **Ask about the chosen.** Last among the actions for what is chosen, after the set and batch actions and their … menu, the Ask speech bubbles, named "Ask about the" and how many, such as "Ask about the 3 selected". Anticipation first: the set and batch actions are what the platform anticipates, so they come first, and Ask is the free-text way forward for the chosen objects when none of them fits, including when no action applies to all of them. It opens the chat on a conversation about them (4.1, About the chosen).

**Summary of a list** (platform spec 5.2, Summary of a list) sits between the list's title and count and its list bar, on a type's page, a metric's page, a one-type search and an object's tab. It scrolls away with the page; the list bar below it is what sticks.

- **One row of up to four figures** on a card, laid out by the room the card has, not the window's width: one to a row in a narrow space such as a phone, then two, and all side by side when there is room, on a page as in the object panel, so expanding the panel spreads them out. Each has its name and is drawn by Figures (5.1). Under its name each has its bar, then its words, so the bars of a row line up. Words are nearer their own bar than the next one down. It is about as tall as a row of the list's cards, so the objects are still in view beneath it.
- **Parts in no order show the first three,** then how many more are in Filter. Each bar is that part's share of the objects shown. They keep their places while the list is narrowed.
- **What needs attention** is a bar for each of overdue, due within 7 days and urgent that the list has.
- **It can be put away.** Its heading, "Summary", is an Expandable section toggle. The choice is kept on the device and applies to every list. On phones it starts collapsed.
- **Each part is a button.** A stage, a value or a count narrows the list as Filter does, and shows as chosen in both places and as a label under the bar: here in bold on a tinted surface, and as pressed to assistive technology. Choosing it again takes it away. An amount is only read.
- **It follows the list.** Narrowed, its heading says of how many, such as "Summary of 3 of 26 safety cases". Figures change in place and the row keeps its height, so the list does not jump. A value no longer in the list stays, at zero, while the narrowing lasts.
- **It looks unlike a briefing,** which speaks to the person about one object: it has no verdict, health or advice.

**Home** (platform spec 5.1, Home) is each person's homepage, in this order under the greeting: Your world, then Where things stand, then Your work with the To do summary and list. Every section is drawn the same way for every role; only the ontology's metrics and the person's types differ.

- **Your world.** Under the heading "Your world", one tile per metric the person's roles watch, in a gallery: two to a row on phones, four from md up. Each tile is a card with the metric's name, its count large, "of" the type's total in small text beneath when that helps, and its health as a status label with its icon: On track (success), Watch (warning) or At risk (danger). An information-only metric has no label. Status colors are never used for anything else on Home, and the label's word always goes with its color, so health is never told by color alone. When the metric counts any objects, the whole tile is clickable and opens them on a page of their own, with its title as the link, so it can be reached by keyboard and opened in a new tab; a tile that counts nothing is not clickable. The page shows a "Back to Home" link with a left arrow above the heading, which returns to Home however the person came, even from a bookmark or a shared address; then the metric's name as the page's heading, its description and its health under it, then the objects as an object list (4.3). The link stands at the top of the page even when the metric cannot be shown. The page has an address of its own, so it can be bookmarked and shared.
- **Where things stand.** Under the heading "Where things stand", one row per type: its plural name, a link to that type's list of objects, the same page the sidebar's entry for it opens, marked by a small chevron after the name so it reads as a link at rest, and its total (every type's list page begins with the same "Back to Home" link and arrow as a metric's page, above its heading), then a thin segmented bar of its objects by lifecycle stage, then the stages as text, each with a small circle in its stage's color, its name and count, close under the bar (4.5), such as "draft 3 · in review 1". The bar runs the brand's chart ramp (section 1, Visual style) from the first stage, step 100, to the last; in dark mode its own steps, from the same ramp against the dark surface. Segments are separated by a 2px surface gap, and the text beside the bar carries every figure, so the bar is never read by color alone. Each bar is an accessible chart, named for its type with its figures in its description. All the bars share one scale, from zero to the largest total, so rows compare. The legend's markers are circles, never squares, so they are not mistaken for the bar's segments.
- **Your work.** Under the heading "Your work", the To do summary tiles, then a line on keeping up: what the person has done in the last 7 days, such as "You've done 4 things in the last 7 days; 1 item is overdue." Then the To do list.

**The greeting.** Home opens with a greeting as its main heading, in place of the word "Home": the time of day and the person's first name, for whoever is chosen in Profile, such as "Good morning, Chloé". The sidebar and the page's landmark still name the page Home. Under it, one line says how much is waiting and in which capacity, naming the person's roles: "3 items need you as Drug Safety Physician. Nearest deadline first, then the most urgent.", "3 items need you as Quality Lead and Drug Safety Physician.", or "Nothing needs you as Drug Safety Physician right now." The count, such as "3 items", is a link to Your work further down the page: choosing it scrolls there, smoothly unless the person asks for reduced motion, and moves focus to the Your work heading, so a keyboard or screen reader user lands where a sighted person looks.

- The time of day comes from the person's own clock: morning from 5:00, afternoon from 12:00, evening from 17:00, and late night from 22:00.
- Each part of the day has a few greetings, plain or playful, such as "Good evening, Chloé", "Winding down, Chloé?" or "Burning the midnight oil, Chloé?". Some fit a day of the week: "Happy Monday" on a Monday morning, "Happy Friday" on a Friday afternoon, "Weekend shift" on a Saturday or Sunday.
- Which one shows is chosen by the date, so a part of the day keeps the same greeting all day, and the next day may bring another. It changes only when the part of the day does, never at random while the person works.
- The greeting is the same in every domain: it names no object or domain.

**The To do summary** sits above the list, under the heading "Your work", with the standard gutter between the heading and the tiles, as between any section heading and its content. Four count tiles: waiting, urgent, due within 7 days and overdue, each a number with its name. They are selectable cards that work like one set of radio buttons: choosing urgent, due or overdue narrows the cards to those items, and choosing waiting shows them all again. Two tiles to a row on phones, four from md up.

### 4.4 The object panel

Every object opens in a side panel (platform spec 5.1, Within an object). It is the Choose step's primary-detail pattern: PatternFly's Drawer, its panel over the content area.

- **Opening.** A click anywhere on a card opens its object, except on the card's buttons. The card's title is also a button, so keyboard and screen reader users open it the same way. Cards and linked objects inside the panel open the same way, and so do search results.
- **Size.** The panel slides in from the right and takes three quarters of the content area from lg up, and all of it below. From lg up, Expand widens it over everything below the masthead, the sidebar too, so the person never chooses a destination whose content the panel hides; Restore returns it to three quarters and brings the sidebar back, and so does opening the sidebar with the menu button. As in Notion, an object opened from a card, a row, a link or a search result always opens at three quarters, as a peek, whatever size the panel last had; Expand lasts while the person moves in and back through the panel, until it closes. The masthead and the process dock stay in reach, and at three quarters, so do the sidebar and the cards behind the panel: choosing another card opens that object in its place.
- **Top bar.** Locked to the panel's top, so its buttons stay in reach while the object scrolls beneath it. It is the panel's surface, nearly opaque, so what passes beneath does not compete with the buttons; a list bar in the panel sticks just below it. It holds, in order: Back, a left arrow named "Back to" the previous object's identifier, once the person has moved in. Expand or Restore. Previous and Next, an up and a down chevron, immediately left of Close. Close, an X at the top right, which closes the whole panel; Escape does too. Focus moves to the object's heading as the panel opens, and back to the card that opened it as the panel closes.
- **Previous and Next.** An object opened from a list, of cards or rows, on a page or in one of the panel's tabs, steps through that list without closing the panel: Previous shows the one before it, Next the one after, in place of the one shown, in the list's order as the person saw it, chosen, filtered and sorted. Their tooltips say where the person is, such as "Next, 4 of 9". At either end the one that leads nowhere stays in place, unavailable but still focusable, so the bar does not shift. An object opened from anything but a list, such as a link in the overview, has no list to step through, so neither shows.
- **Moving in.** Opening a related object slides the current one out to the left as the new one slides in from the right. Back reverses it. The slide is timed by PatternFly's motion tokens; with reduced motion asked for, the content changes without moving.
- **Header.** The type's name as a small link to that type's list, then the identifier in small, subtle text, such as "Adverse Event · AE-005", the title as the panel's heading, the state as labels, the deadline and urgency as status labels, and the methods the person can run now as buttons, primary and secondary as on a card (4.3, Primary methods), then Edit as a secondary button when the person may edit the object now, then Preview as a secondary button with an external link icon when the object holds a world description (platform spec 3.4, Many worlds), which opens its preview world in a new tab, showing a spinner while the world is built and, if it cannot be built, a danger Alert under the header with the reasons, then Ask about this, last in the row (4.1), or alone where the methods would be when there are none. Running one opens its process as from a card. While a page pattern, such as Compare and decide, is in front, the panel steps aside; after any commit it shows the object as it now is.
- **Journey** (platform spec 5.1), under the header: the object’s lifecycle as PatternFly’s progress stepper, named "Journey" and the lifecycle's name, such as "Journey: Workflow". Each stage is a step, labeled with the stage:
  - a passed stage is a success step;
  - the current stage is the current step, with "Now" as its description, an info step, or, at an exit, a danger step;
  - a stage to come is a pending step;
  - a skipped stage is a pending step described "Skipped";
  - a stage not known, before an exit whose leaving point is not known, is a pending step described "Not known".

  An exit replaces the stages after the one it left from, so a refuted signal reads detected, under evaluation, refuted. The stepper is vertical below md, where five stages side by side would not fit, and horizontal from md up. Colour is never the only signal: every step has its stage in text, and the current one says Now.
- **Tabs** (pattern `object`) under the header: Overview, then one tab per relationship end that holds many objects, each with its count, contained objects first. On phones the tabs scroll sideways.
  - **Overview.** The briefing, below, then Details: the properties as a description list. A value an outside agent wrote says so after it, in small, subtle text, such as "Written by Northbridge query agent", so a person weighs it as an outside claim (platform spec 3.4, Outside agents, Exposure). A web address is a link to it, the address itself as its text with an external link icon after it, as in a line of text (Button, link, inline), and it opens in a new tab, which assistive technology is told as well as the eye, so the platform is never left behind; an address too long for its column breaks anywhere rather than running past it. Only an http or https address is a link (view spec `visits`): any other reads as text, so a stored value never runs as script. Then Linked, the ends that hold at most one object, each named by the type at its other end, such as Study, or by its relationship when two reach the same type or it reaches the object's own type, such as "Duplicate of", with a link to the object or None. Then the type, its domain and the last change: the method, who ran it and when.
  - **The briefing** (platform spec 3.3, Briefings) opens the Overview, before its details. It is one column of tiers, each a section (4.5), from general to specific, and drawn the same way for every type and role:
    1. **Verdict.** One line, larger than body text: its health as a status label, as on Home, then the sentence. A sentence a model wrote ends with the AI cue, "Worded by AI", with the model in its tooltip, and takes the place of the rules' sentence. Where one may come, the sentence's place holds two lines from the start, so from md up what is below it does not move; on a phone a long one takes a few lines more, and what is below moves down. The change is not announced: it says the same thing better.
    2. **Your move.** The work waiting inside the object, grouped by method, such as "Close query · 3", each opening those objects as a list; then what others hold, in one quiet line, "Held by:" and each role with how many of the objects here wait on it, such as "Clinical Reviewer 7", each a link to them; last, "nobody" with the objects that have a task open that no one may do. The object's own methods stay in the header and are not repeated here as buttons; for an object that moves along, a line for each step open on it says whose it is, such as "Answer request waits for the Clinical Reviewer."
    3. **Vital signs.** Up to four tiles, as Home's Your world draws them, two to a row on phones and four from md up. A number of days says its date beneath, such as "due Jan 3, 2027" or "since Dec 14, 2026". An amount is its total, with "in total, across 12 claims" beneath, or its middle value, with "middle of 12 claims, from 200 to 9,400"; thousands are parted, and an object's own amount has nothing beneath.
    4. **Shape.** Up to three figures, each under its question as a heading, such as "Where is the unverified data?", drawn by Figures (5.1). One to a row on phones, two from lg up.
    5. **Specifics.** The few objects behind it as a compact list, each opening in the panel, with a link to the rest, such as "See all 14".
    - Then **Details**: the properties, Linked and About, as below.
    - **A figure opened** shows its objects in the Overview's place: a link back to the overview, the figure's name and what it counts, then the objects as an object list like any other (4.3). An object opened from there comes back to it. A tile is chosen anywhere, and its title is its button; any other figure has a link of its own, named for its figure.
    - **Past a tier's limit,** for a person with several roles, the rest are behind a link that says how many.
    - **Why this overview,** a quiet link at the briefing's foot, says which briefing it is, its version, for which role, which model worded its verdict or why none could, and what each figure counts. For an owner of the type it ends with a small secondary button, **Change this overview**.
    - The header, journey and tabs show at once. The briefing's place shows a spinner only if it is slow. If it cannot be read, a plain Alert says so and the details follow.
  - **Each other tab** says what the relationship means from here, such as "This study enrolls these patients.", then lists the objects as an object list like any other (4.3): the list bar, with selection, batch actions and the choice of cards or a list, then the objects, each with the methods the person can run on it. Or it says there are none yet.
  - **Activity**, last, on an outside agent's own page only (platform spec 3.4, Outside agents, Audit): what it committed and proposed, newest first, each with the method, the object, when, and the reason it gave; then what it read, newest first, each with the object and when. Each is a compact table, under a heading that gives its total, and shows the latest fifty. The tab's count is the commits and proposals.

**Changing an overview** (platform spec 3.3, Briefings). A large dialog in the Fill in archetype, titled Change the overview and the type, with two columns, stacked below 992 pixels:

- **What it answers,** on the left: the role, with what it is given now; where a model is connected, Draft with AI, a small secondary button, then a purple Drafted by AI label naming the model and an alert for whatever was left out and why; the guidance; and the questions in their three tiers. Each question is a quiet link with what kind it is and why it is asked. Opened, it becomes a compact card holding its fields, in place: how it is shown, what it reads, its thresholds, its name, what it counts and why. Every choice comes from what the gateway says the role may read. Below the fields, the person can say what is wrong and have the model change that one question. Moving a question and taking it out are buttons with words. A problem is said under its question, in the danger color, and never moves the field being typed in.
- **How it is used,** within what it answers (platform spec 3.3, Improved from use). Under the role, one small line says how many visits the counts are from, that they are never of one person, and what people went on to ask about. Beside each question that still has its name, a small line says in how many visits it was opened, or that it never was. A figure in use that is no longer among the questions by its name is named in the first line's list. Until there are counts, the line says when there will be. They are plain small text, never a warning color: a figure nobody opens may still be read.
- **What they see,** on the right: the overview on a real object the person chooses, As drafted or As it is now, in a compact card. It is drawn again shortly after each change, and stays in sight while the questions scroll (the catalog's GridItem staysInView). It is a sample: nothing in it opens, so its links are plain text and its chart's key keeps its swatches (Content chartColor). A small line says it is shown with what the person may read, and names each question the overview does not show here, so nobody takes it for the whole.
- **Sending.** One line above the footer says who approves it and who puts it in use, or an alert says why it cannot be sent, from the start and not at the end. Send for approval is disabled until the overview has been drawn with no problem and differs from the one in use.
- **Setting it aside.** Closing or minimizing keeps the draft in the dock, for each role worked on, and a model at work carries on; Discard draft ends it. A draft of a version no longer in use says so and offers to start again. Once sent, a notice says who has it and links to the change set.

### 4.2 Light and dark mode

Every component, pattern and view works in both light and dark mode. Dark mode is PatternFly's own dark theme.

| Appearance setting | Behavior |
|---|---|
| Automatic (default) | Follows the local time of day: light from 07:00 to 19:00, dark otherwise. Switches at those times without a reload |
| Light | Always light |
| Dark | Always dark |

- The day hours are configuration, not code.
- The setting belongs to the person and will live in their user context (platform spec 3.3). Until identity exists, it is kept on the device.
- Because colors come only from tokens (rule 2), components need no theme-specific code.
- The page sets its own base text color, background, font and line height from tokens, on the page itself, not only through PatternFly's low-priority base styles. A page the platform is embedded in, such as a preview host, can then never turn text black on the dark theme or change the chrome's alignment.
- The accessibility scans in section 4 run in both modes.

### 4.5 Spacing and grouping

Space is how a page shows what belongs together. Three distances do the work, and every view uses them the same way, so a person can tell at a glance which things are one group, which are peers, and where a new section starts.

| Distance | Size | Where |
|---|---|---|
| **Group** | 8px (4px for a title and its summary) | The parts of one thing: a heading and what it holds, a name and its bar and legend, a count and its total |
| **Peers** | 16px, PatternFly's gutter | Things of equal rank in one section: cards in a gallery, items in a stack, tiles in a grid |
| **Section** | 32px | One section from the next: the greeting from Your world, Your world from Where things stand, an overview's Details from its Linked, a dialog's fields from What will change |

- **Nearer what it heads.** A heading is always closer to the content it introduces than to whatever came before it, by at least two to one. Section spacing is larger than group spacing so the heading reads as the start of something, never as a label for the section above.
- **The navigation stays together.** Its items sit 8px apart as one list, Home first, at the top of the sidebar however tall the sidebar is; extra height is empty space below the last item, never spread between items.
- **A legend belongs to its bar.** In Where things stand, a row's name, bar and legend are one group, close together, and the rows are peers set 32px apart, so a legend is never nearer the next row's name than its own bar.
- **Aligned along a row.** Where tiles sit in a row, the same things sit at the same height. A metric tile's count and total are at the top and its health label is pinned to the tile's foot, so the labels of a row line up however many lines each name takes.
- **Tiles follow the room they have.** Metric tiles and To do's count tiles go four across only when the area they are in is wide enough to give each about 9.5rem (150px), and two across below that. The area is measured, not the screen: with the chat open beside the page, or an object's panel, there is far less room than the screen suggests. A tile's own control, such as the round select circle, sits at its top right inside the card, never past its edge.
- **A list bar stands clear of its list.** The bar and the objects below it are one group, 16px apart, so the view toggle and the Select link never crowd the first card.
- **One line, one center.** Text in a row of items, such as a count beside its health label or a name beside its total, carries no paragraph margin, so the items sit on the same center line.
- **Optical alignment.** An icon-only button that starts a row, such as Ask on a card with no method buttons, is pulled left so its glyph lines up with the text above it, and its own padding adds no height to the card.
- **Fair targets.** Checkboxes and radio buttons in a form are in rows at least 32px tall with 4px between, so each can be tapped without catching its neighbor. Every interactive target is at least 24px, as WCAG 2.2 requires.

- **Room inside containers.** Cards, the object panel's body, dialogs, popovers and the content area's sections have PatternFly's padding at 110%, so content has a little more air inside its container. Only the padding grows: the three distances between things, above, stay as they are, and so do the radii. A compact card grows by the same tenth.

On phones, from 320px:

- **Wrap, never clip.** A dialog's title wraps onto the next line; its buttons wrap rather than squeeze, so a button's label always has its padding. A list bar's controls wrap onto another row; "3 selected" is never broken in two or cut off, in the object panel beside an open chat as much as on a phone. The bar measures its own width, not the screen's: when narrow it drops the thin divider after the selection control, which would be left stranded at the end of a row, and while objects are chosen it leaves out New and Add, so it is never more than it needs to be.
- **Radio buttons stack**, one to a row, rather than wrapping raggedly side by side.
- **The masthead keeps the page's 16px gutter**, so its menu button lines up with the content below, and the product name has the room to wrap onto two lines without being cut.
- **Menus keep an even margin** to the screen's edge on both sides.
- **Each area scrolls by itself.** Scrolling moves what is under the pointer and nothing else: the page, the object panel over it, the notification drawer, the chat, or an open Settings or Profile menu. An area that has reached its end stops there and never moves the one behind it. A menu is never taller than the window; a long one scrolls inside itself. Each object the panel shows starts at its top.
- **No page scrolls sideways.** Wide content, such as a table, scrolls inside its own container.
- The object panel's top bar is a thin band, with the object starting directly beneath it.

---

## 5. Run-Time Catalog

The catalog lives in `packs/patternfly/catalog/` as JSON. Four files, each with a schema in `packs/patternfly/catalog/schema/`.

| File | Holds |
|---|---|
| `tokens.json` | The token subset the platform uses. Tokens are named, not copied: values come from PatternFly, so light and dark stay in sync with it. The one exception is the platform brand's palette: under its key, the PatternFly palette and chart tokens its color sets, each with its value, and for a chart token its value in each mode (section 1, Brands). It sets the same tokens a look sets |
| `components.json` | Every allowed component: id, atomic level, PatternFly import, purpose, when to use and avoid it, allowed props (as JSON Schema), slots, responsive behavior, accessibility notes and at least one example |
| `patterns.json` | Every allowed pattern: its template, layout, slots, and the conditions under which it fits |
| `view.schema.json` | The schema of a view spec, the only thing the Compose agent may output |

The catalog is curated by hand and checked by automated tests against the pinned PatternFly packages: every import must exist, every props schema must compile, every example must validate, and every token must exist. Platform CSS may use only tokens listed in `tokens.json`. It holds no raw colors, except the brand's palette, which is declared in one stylesheet with exactly the catalog's values, so the brand is changed in the catalog and nowhere else.

Allowed props use PatternFly's prop names, so the renderer passes them through. Two exceptions: `label` carries a component's text, which the renderer passes as children (or as PatternFly's own `label` prop for components that have one, such as Checkbox), and Icon's `name` picks an icon from `@patternfly/react-icons`.

The catalog grows by atomic level. It starts with tokens, atoms and layouts. Molecules, organisms and patterns are added when a view needs them, each with its tests.

### 5.1 Pattern selection rules

Patterns are chosen by rules, not by free generation. The rules read the core loop step, the object and the context. This is what makes the same task produce the same UI shape (platform spec 5.4).

| Core loop step | Default pattern | Varies by |
|---|---|---|
| Orient | Dashboard inside the Page template, navigation generated from the ontology | Persona, open work, deadlines |
| Find | Filters and Toolbar over a Table, or Card view for few, visual objects | Result count, object type |
| Choose | Primary-detail: the object in a Drawer, valid methods as actions | Object state, persona permissions |
| Declare | Chatbot input or method buttons, side by side | Persona preference, task complexity |
| Compose | The pattern of the method's interaction archetype, in the table below | The archetype (platform spec 5.4) |
| Commit | Preview as a Description list of before and after, then an Alert with the outcome | Whether the change is reversible |
| Continue | Next steps in the outcome's Alert: link buttons named for the method and the object, each with why (After every commit, below) | What the change opened to the person |

#### Figures

A figure's display is chosen by what it shows, never by a briefing, a model or a type. These rules serve briefings, summaries of lists and Home.

| What it shows | Display |
|---|---|
| One count or amount | A stat tile: its name, the figure large, and its health when it has one |
| A share of a whole, or progress to a target | A thin bar filled to its share with the target at its end, the rest a quiet neutral that no mode makes stronger than what is filled, and both figures in words, such as "10 of 240" |
| Parts in an order, such as lifecycle stages | One segmented bar, its stages as text beneath, as Home's Where things stand |
| Parts in no order, such as sites | Horizontal bars on one baseline, longest first, the first six and then how many more |
| Change over time | A line, or bars when each period is a count of its own, the latest at the end, with each period that has any beneath as text, such as "Week of Dec 21 3"; fewer than three periods are given in words |
| Lowest, middle and highest | The three figures in words, on a thin line that places them |

- **The figures are always in text** beside the chart, and the chart's description gives them in words, so it is never read by color or shape alone.
- **No pie, donut or gauge.** People compare lengths better than angles, and a bar fits a phone.
- **Bars start at zero,** and two figures side by side that measure the same thing share one scale.
- **Color means one thing.** A chart takes the brand's ramp. Status colors are for health only.
- **A part is a link** to the objects it counts, marked with its color where the chart has more than one, with a target of at least 24 by 24 CSS pixels, and can be reached from the keyboard.

#### The pattern hierarchy

Every interaction a method opens is described at four levels, and each rule is written once, at the highest level where it is true. A rule reaches everything below it; a level below adds to it and never contradicts it. A rule that would contradict one above it is a change to the rule above, made there.

| Level | What it covers | Its rules |
|---|---|---|
| **Shared** | Every pattern | Shared rules, below (S1 to S10) |
| **Pattern** | One UI shape, such as the single-action dialog, wherever it is used | Patterns, below |
| **Use** | One application of a pattern, such as Confirm, with its words and buttons | Uses, below |
| **Case** | One method in one world | Only an override in the ontology, recorded and rare (platform spec 5.4) |

What decides which pattern and use a method gets is apart from the hierarchy: the archetype rules of platform spec 5.4. The hierarchy says how each one looks and behaves once chosen.

**What the person contributes.** Each use asks the person for one kind of thing, from least to most, and its pattern is the shape that collects it:

| Contribution | The person | Patterns |
|---|---|---|
| Nothing | Is told afterwards | Notification |
| Assent | Says yes, or that they have taken it in | Single-action dialog |
| Values | Gives a few values | Short form, Wizard |
| A choice | Picks among objects or options | Picker, Side by side |
| A judgment | Judges what was proposed for them | Review panel |
| Their own words | Describes it | Conversation |

**Modifiers** attach to a use without changing its pattern: **Signed**, the change is signed with its meaning (platform spec 3.4); **Tracked**, it runs in the background and is followed; **Many**, it acts on a batch or a set (platform spec 5.4, Acting on many objects); **Stepped**, its inputs are given in steps.

**Shared rules.** Every pattern:

- **S1. Titled for the work.** Its title is the method and the object's identifier, with the object's title under it, such as "Close query · Q-01".
- **S2. Opens over the view, or in its place.** A dialog opens over the view the person is in; a page pattern takes the place of the view, and Back returns to it. Which a pattern does is its own rule.
- **S3. Fields come from the inputs** (Fields come from the inputs, below), with their choices and defaults from the gateway, and a skill's proposals pre-filled (Proposals from skills, below).
- **S4. Preview before commit.** As soon as every input has a value, the preview from the gateway: each value that will change, from old to new, each object that will be created, and each effect recorded as pending work, said plainly as later work. If the method would fail, its reasons instead, and the commit button stays disabled.
- **S5. The commit button names the work.** It is named for the method, or for the method's commit action where it names one (platform spec 5.4, `p:commitLabel`).
- **S6. Cancel changes nothing.** Cancel, or Back on a page, closes the pattern and changes nothing. Where the actions sit and in what order: not yet stated, so PatternFly's own placement for the surface applies.
- **S7. Minimize, in one place.** Every pattern can be set aside (Setting a process aside, below), from the same place.
- **S8. The outcome, then what comes next.** After the commit, the pattern closes and the person is back where they came from, with a success Alert saying what changed, then Next steps and Handed on (After every commit, below).
- **S9. Generated content is marked** until a person accepts it (section 6, rule 5).
- **S10. On phones,** every surface takes the full width of the screen, less PatternFly's standard margin, and scrolls inside itself when tall.

**Patterns.** Each pattern's own rules, added to the shared ones:

| Pattern | Surface | Its rules |
|---|---|---|
| Notification | A toast, then Notifications | Says what was done, on which object, and how it ended; nothing to decide. Not yet built, except as the end of a tracked run |
| Single-action dialog | Modal, small | The question, the preview, then one action; no fields |
| Short form | Modal, medium; large when the form has a sample beside it | One field per input, the required first, then the preview |
| Wizard | Modal | One step per group of inputs, then a review step with the preview, then the final action; Back returns a step |
| Picker | Modal, medium | A searchable list of the objects that qualify, each by its identifier and title, then the preview |
| Side by side | Page; a modal for a set | The objects side by side as cards, in the same order, each row that differs marked Different; they stack on phones. Then the decision, then the preview |
| Review panel | Page, or the foot of a Conversation | The proposal, marked as generated until accepted, with what it came from; Accept, Edit and Discard |
| Conversation | Modal, large | Questions one at a time, answered in words, kept on the server; continues as a Review panel when the skill has enough |
| Progress tracker | The open dialog, then the object's card | The run's status and progress; the person may close it and keep working, and a Notification tells them when it ends |

**Uses.** Each use names its pattern and what it adds; the archetype it serves today is from platform spec 5.4:

| Use | Pattern | Modifiers | Archetype | It adds |
|---|---|---|---|---|
| Confirm | Single-action dialog | | Confirm | The action is named for the method, with Cancel |
| Start | Single-action dialog, or Short form when it has inputs; then Progress tracker | Tracked | Start and track | The preview says what the run will do, as work that starts on the press; Keep working while it runs, Done once it ends |
| Fill in | Short form | Many, where the method runs for many | Fill in | |
| Create | Short form | | (Creating and editing) | Titled New and the type; the action is Create |
| Edit | Short form | | (Creating and editing) | Titled Edit and the identifier; starts from the current values; the action is Save |
| Step by step | Wizard | Stepped | Step by step | |
| Review and sign | Wizard | Signed | Review and sign | A Sign step: the signer, the meaning, and that the time is recorded; the action stays disabled until the typed name matches |
| Choose an object | Picker | | Choose an object | |
| Compare and decide | Side by side | Many, for a set | Compare and decide | For a set, the comparison's rows first, such as each alternative's forecasts against their targets, a missed target marked as a warning, then the other differences; the action names the decision and the chosen object, such as "Select SSC-3" |
| Review a draft | Review panel | | Review a draft | Asks for the draft at once, with a spinner naming the model |
| Talk it through | Conversation, then Review panel | | Talk it through | Three ways in (below); assumptions first |
| Run ended | Notification | Tracked | Start and track | Tells the person how a run they started ended |

A use not in these two tables is not yet built, whatever the platform spec names; each joins one, with its tests, as it is built.

**Uses a problem class adds.** These add to whatever pattern the archetype draws, wherever their problem class appears (platform spec 5.4, Problem classes), read from the method's steps and its inputs' marks.

| Use | Problem class | Where | What it adds |
|---|---|---|---|
| Irreversible commit | Point of no return | The pattern its commit is drawn in | Before the action, after the preview, an inline warning Alert titled "This can't be undone", with the line "There is no method that reverses it."; in Review and sign, on the Sign step, above the name. The action keeps the primary variant: PatternFly's danger variant is for a change that also destroys or removes, and no method does yet |
| Give a reason | Explain why | Short form, or the pattern its other inputs are drawn in | The input is a text area, whatever its kind, with the helper text "In your own words. It is recorded with the change.", and is never pre-filled. Where a skill proposes a wording, it sits under the field as a suggestion: the mark (below), the wording, and a link button Use this, which puts it in the field for the person to change |
| Recommendation | Missing facts, the person's judgment | Beside a field of the pattern it is in | Where a skill proposes a value for the person's judgment, it sits under the field and is never chosen for them: the mark (below), then "Recommended:" and the value, then the skill's reasoning in small text. The person chooses the value themselves |
| Done | Follows from the data | Notification | A notification for work that ended as it should, such as a run that finished, with a compact green Label "Done" beside its title |
| Needs you | Follows from the data | Notification; the dialog when a method cannot run | A notification for work that came back to the person, such as a run that failed or an agent paused, with a compact Label "Needs you", red, or orange for a warning, then on its own line "What clears it:" and the methods that clear it, where the platform knows them. In a dialog whose method cannot run, each of the gateway's reasons is followed by "What clears it:" and the methods that clear it, where the ontology says (platform spec 3.4, Offer methods) |
| Why you're asked this | Every class | The last item of the body of a Confirm, Fill in, Choose an object or Start and track dialog, and of Review and sign's Review step, before the actions | A collapsed ExpandableSection, "Why you're asked this": each step's class as a term, with its sentence why, addressed to the person as you, then in small subtle text who chose them: "By the rules", "Pinned to the rules", or the purple Label "Suggested by AI" with the model in its Tooltip. Where a model was connected but the rules decided, one quiet line says why. While the steps are chosen, it is left out |
| One option taken | Follows from the data, where only one qualifies | The field of the pick | The field is filled with the only object or person that qualifies, as a value the person may still change, with the helper text "The only one that qualifies" |

A suggestion or recommendation is marked as generated content (S9): PatternFly's purple Label "Suggested by AI" with the model in its Tooltip when a model proposed it, or "Suggested by" and the skill's name when its reference procedure did.

**Problem classes** (platform spec 5.4, Problem classes). Each class is drawn by one pattern and use, so the same kind of need always looks the same. The uses in italics are not yet built: until they are, the archetype rules decide. Irreversible commit, Give a reason, Recommendation, Done and Needs you are built, and add to whatever pattern the archetype draws.

| Problem class | Pattern | Use |
|---|---|---|
| Follows from the data | Notification | Done; Needs you when it meets a disagreement |
| Go-ahead | Single-action dialog | Confirm; Start when it runs long |
| Vouching | Single-action dialog | *Attest*: the action names what is vouched for |
| Point of no return | Single-action dialog; Review panel when there is much to read first | Irreversible commit: it says the change cannot be undone, and its button uses PatternFly's danger variant only where the change also destroys or removes |
| Handing over | Single-action dialog; Picker when the person chooses who receives it | *Hand off*: it names who receives the work |
| Missing facts | Short form; Wizard when there are many | Fill in; Step by step. An input that is the person's judgment shows a proposal as a Recommendation beside it, with its reasoning, never filled in |
| Explain why | Short form | Give a reason: a text area the person writes; a suggested wording, where there is one, sits beside it, marked "Suggested by AI", with Use this, which puts it in the field for the person to change |
| Pick from what exists | Picker; none when only one qualifies, and the preview says so | Choose an object |
| Weigh alternatives | Side by side | Compare and decide |
| Judge a proposal | Review panel | Review a draft; *Approve a proposal* for proposed values |
| Hard to put in fields | Conversation | Talk it through |

An operation broken into steps (platform spec 5.4, Breaking an operation down) draws each step by its class's pattern, one after another in the same surface where they can share one, such as a reason above the irreversible commit it justifies, with how far along it is as "Step N of M", and the preview of what the whole will change before its commit.

**Talk it through** (platform spec 5.4) is a large modal titled with the method and the object, such as "Shape the domain model · DM-1", with the object's title under it and Minimize beside its close button, opening over the page as every other method does, so it never reads as the page itself. Inside it are PatternFly's chatbot components (`@patternfly/chatbot`), the same as the chat panel's, laid in the modal rather than docked:

- **The conversation.** A Message box of Messages: the skill's questions as bot messages, with Pablo's portrait mark as the avatar (4.1, Brand logo), in every world whatever its look, so the person is talking to Pablo; the person's answers as user messages. Each question carries why it is asked, in small text under it. Quick responses under the latest question offer "I don't know" and "Give me an example"; choosing one sends it as the person's answer.
- **Answering.** A Message bar at the foot, its placeholder "Answer in your own words". Sending shows the answer at once and a typing indicator while the next question comes.
- **Leaving and coming back.** Minimize sets the process aside, like any process (5.1), with how far along it is as "N questions answered". The conversation is kept on the server, so a reload or a restore opens it where it was. Discard ends it, after a confirmation.
- **When the skill has enough,** a last bot message says so, and the modal continues as Review a draft below the conversation: the proposal, marked "Suggested by AI" with PatternFly's AI label and the model in its Tooltip, part by part, each with the sentence it came from as a quote under it; then Accept and Discard. Where the proposal changes a version, each part says whether it was added, changed or removed. A world description (platform spec 3.1, From a description) is read in the person's terms, never as its form: a section for each of the world, its areas of work, the things, how they relate, the changes and their rules, who does what, the people and the examples, each a Title and a description list with a group for each part, such as a thing with its details, its stages from first to last, how it can end early and its kinds. Who sees what is read where it belongs, never as a section of its own: a thing says that it holds details about a person, which detail identifies them and which are seen only by some roles, and whether people work within it or how it belongs to the one they work within; a change says the meaning of its signature, under what it records who made it, and who may not make it; a role says what it sees that others do not, what is withheld from it, that it sees no details about a person, and that it works only where its people are assigned; and a person says where they are assigned. A part's source shows as its quote only where it is found word for word in the person's answers, as a value's quotes are kept (platform spec 3.3, Asking). Joins (platform spec 3.1, Input) read the same way: the world, then One thing in both, each pair of things declared the same, Called differently here, each rename, then what crosses the areas as a world description's relationships, changes, roles, people and examples are read, and last Working across areas, what each widened role also sees, runs, makes and edits, and the details it sees there that others do not.
- **When it fails,** the reasons appear as a bot message in the person's words, and the conversation goes on.
- The close button ends the modal as Back does; the conversation is kept on the server, so opening the method again carries it on. On phones, the modal takes the full width and the Message bar stays at the foot of the screen.

**Three ways in** (platform spec 5.4, Talk it through). The modal opens on a start before the conversation, and nothing is asked of the model until one is chosen; a conversation already under way opens where it was instead: the line "How do you want to start?", then three selectable cards in a row, one chosen at a time (pattern `choose-a-starting-point`): **Write it out**, "Paste or type what you have"; **Upload a document**, "A PDF of up to 100 pages"; and **Help me describe it**, "Answer a few questions". Write it out shows a large Text area beneath; Upload shows PatternFly's File upload, accepting PDF only (`accept: "pdf"`, which holds the file as base64 with its name and size), which says why it refuses any other file in error helper text naming it. A primary Draft it button starts the draft, disabled until there is text or a file (Start, for Help me describe it), with a Spinner and "Reading your document" while it runs; a refusal, such as a file over 100 pages, shows as a danger Alert above the button. Upload a document is not shown where the connected model does not read documents. Help me describe it starts the conversation as above. On phones the cards stack.

**Assumptions first.** In Review a draft from a text or a document, the parts that are assumptions come first, under the heading "Not in your document", each with PatternFly's orange Label "Assumed" and what was assumed. Each has Accept, Change, which opens a one-line field for a sentence, and Ask for help, which carries on as a conversation about the assumptions alone. An assumption once accepted shows a green Label "Accepted" in place of its buttons; one changed leaves the list, as the revised part no longer assumes it. Until every assumption is settled, the review's Accept button is disabled, with helper text "Accept or change each assumption first". Each of these buttons names the assumption it settles (view spec `settles`: its part and accept, change, send or help), and its accessible name says which, such as "Accept Example CLM-1". While the skill asks about the assumptions, the Message bar returns beneath the conversation and the proposal stays below it. The other parts follow, each with its sentence, or "Page N" and its words, as its source.

**A variation's form** is Fill in at its widest, a large modal, split in two (Grid, half each from md): the fields on the left, then what will be created; on the right, under the heading "How it looks", a sample in the variation's look, once in light mode and once in dark, one above the other, as the right half is too narrow for two side by side. Each sample is the product name as a heading, a card with a status Label, a line of text and a link, and a form's primary and secondary buttons. It is drawn in a frame of its own (view spec `framesLook`), because PatternFly declares its semantic tokens on the page's root and a look reaches them only from a root: a blank document with the page's styles copied in and the look's stylesheet after them, made in the browser from the values with the same code the gateway uses, nothing fetched into it, and inert, so no one can tab into it or press its buttons. A product name not yet given shows as "Product name" and a choice not yet made as the platform's own look has it; while the values cannot make a look, such as while a color fails, the sample keeps the last look they made. The brand color is a Text input for its hex value, with a swatch of the value beside it once it is a color (catalog Text input `swatch`). Once it has six digits it is checked as the gateway checks it: when a contrast pair fails, the field is marked in error and described by error helper text (catalog Helper text) naming each pair it fails with its ratio, and a link button "Use #XXXXXX" puts the nearest color that passes in the field (view spec `fills`); text that cannot become a color says so. Typeface, corner radius, density and surfaces are radio buttons side by side. The logo is a File upload, SVG only (`accept: "svg"`, which holds the SVG's text), refusing any other file in error helper text naming it. On phones the sample goes below the fields.

**Starting points** (platform spec 3.3, Skills). When a skill names the ways to begin creating a type, New opens first on a choice, a medium modal titled New and the type (pattern `choose-a-starting-point`): the line "How do you want to start?", then one card per way, in order, side by side from md, its name as the title and what it does as its line. A way that can run is a selectable card; one that cannot is a plain card with a "Not available" label and why, in small text, so it is seen but cannot be chosen. When only one way can run, it is chosen to begin with. What the chosen way needs appears beneath, one group at a time:

- **A way with options,** such as Create, shows its options as a second row of the same cards.
- **A template** shows the approved templates as selectable cards, each its name, what it is for, and in small text its version and what it brings, such as "Version 1.0 · 3 stages, 6 checks". Choosing one shows its blanks as required one-line fields.
- **A document** shows PatternFly's File upload, PDF only, as in Three ways in.

Continue, disabled until everything the way needs is given, opens what it begins; Cancel closes. While a document is read, a Spinner reads "Reading your document" and says it can take a few minutes; a refusal shows as a danger Alert, with everything given kept.

**Completing a whole** (platform spec 3.3, Starting points, A whole) is a large modal titled New and the type (pattern `complete-a-whole`), its description naming what it was started from. In order:

- **The authoring tool,** where the starting point names one: an info Alert titled with the tool's name and "is not connected yet", saying that it would open here and that the person completes the object below instead.
- **The object's own fields,** as in Creating and editing, filled in from the template or document.
- **What it brings,** a heading with how many parts are kept, such as "38 parts": one expandable section per type of part, its toggle the type and how many, such as "Checks (6)". Each part is a checkbox, checked, named for the part, with its details under it in small text, and "Page N" for one read from a document. Clearing it leaves the part out, with what it contains, which then shows unchecked too. What was read under AI carries a "Read by AI" label with the model in its Tooltip, and anything left out in reading is listed with why.
- From scratch, one line says that it starts with no parts, and that they are added from its page.

Its buttons are Save, disabled until the gateway accepts it, with any refusal in a danger Alert; Back, which returns to the choice with everything kept; and Cancel.

**Creating and editing** open as Fill in, a medium modal titled New and the type, or Edit and the object's identifier. The required fields come first, marked as required, then the optional ones under the heading Optional. Editing starts with the object's current values. The preview lists what will be created or what will change, and the button says Create or Save.

**Taking the whole screen.** Creating and editing, from the first choice of a starting point to Save, has an **Expand** button from lg up: the expand icon of the object panel (4.4), left of Minimize. It gives the modal the whole window, over the masthead, the sidebar and the dock, because an authoring tool that opens in it needs all the room there is. **Restore**, in its place, brings the modal back to its size, and so does Escape, which otherwise closes it. What is given stays as it is, and the size is kept from one step to the next and while the process is set aside. Full screen, the form uses the width: the fields at the left, and at the right what they make, which is the parts of a whole or the preview. Below lg the modal already takes nearly all of the screen, so there is no Expand.

**Fields come from the inputs.** Each input's kind decides its field: text gives a text area, a value from a concept scheme gives radio buttons side by side for up to five values, so each has room to be tapped, and a select beyond that, an input that takes many values from a scheme, or a create form's many-valued link (platform spec 5.3), gives a group of checkboxes, one per value or object, stacked so each label reads in full, an input that takes a file, such as an export to import (platform spec 3.3, Both directions), gives PatternFly's File upload, one file, its name and size shown once chosen and Clear to choose another, and the file is read only when the method is previewed or committed, an input of permissions (platform spec 3.3, Changing what a holding grants) gives the same checkboxes, checked for what the holding grants now, or, for a role match (platform spec 3.3, Both directions), for reaching every type that holds no personal data, in one group per object type, headed by the type's name, side by side; the types the holding acts on are shown, and those it only reads, then those it does not reach, are each collapsed in an expandable section whose toggle says how many it holds, such as "Show 40 types it only reads", a person gives a select of people that defaults to the person acting, an object gives a searchable list, and a web address gives a URL field. A searchable list is a search field, named Search and the input, above a select of the objects that qualify; with more than eight, typing narrows the select to those whose identifier or title holds the words, and the one already chosen always stays in it. A field with nothing to choose from yet, such as a world model's joins before any domain model is accepted, keeps its label and says so in helper text, "None to choose from yet", in place of its checkboxes, radio buttons or list, so the form still opens and the person sees why it cannot be saved.

**After every commit**, a success Alert says what changed, and the person returns to where they came from, with the object updated and its next tasks, if any, shown. When part of the method was refused and the effects after it did not run, such as a recombination that does not combine (platform spec 3.1, Effect), the Alert is a warning, titled that the method was done but stopped short, with each reason under it, so the person sees what to settle before running it again.

**Putting it away.** The Alert has a close button at its end, so the person can put it away once they have read it, wherever it shows: on the page, in the object panel, or both at once. It never closes by itself, as its next steps are there to choose. Closing it takes its next steps with it, which stay on To do, and moves focus to the heading of where the person is. Only an outcome closes this way: an Alert that says why something cannot run stays while that is so.

**Next steps** (platform spec 5.4, Next steps) come in that same Alert, so they are offered where the person is, never on a page of their own:

- The Alert appears at once with what changed. Below it, while next steps are found, a small Spinner reads "Finding next steps". The Alert never waits for them.
- Once found, the next steps sit apart from what changed, as a group of their own (section 4.5), so they do not read as one more line of the change: a line "Next steps" is followed by each step, at most three, most useful first: a link button named for the method and the object, such as "Assess SC-004", with the one sentence of why under it in small text. An Add is named for the type and the object it goes inside, as the tab's own button is, such as "Add Visit to PT-08". Each says what it does, never "Suggested action" or "AI".
- Steps a connected model chose carry PatternFly's AI cue: a small Label "Suggested by AI" after the "Next steps" line, and a Tooltip on it naming the model. Steps found without a model carry none, and their line says why each is possible now. When a connected model failed to choose them, one line in small text after the steps says so and why.
- **Handed on** follows the next steps, as a group of its own set apart from them (section 4.5), or alone when there are none: a line "Handed on", then each piece of work as plain text, never a button, since it is not the person's to take: the method and the object, then who holds it, such as "Submit SUB-1 · with Dev Raman, the reviewer you named", with why it is not the person's under it in small text when a rule stops them, such as "Prepared by you, so someone else must submit it". Work that nobody holds reads "nobody holds a role that may do this now", after a small warning icon (Icon, warning status), so it stands out. It carries no AI cue: it is read from the ontology, never chosen by a model. It arrives with the next steps, under the same spinner.
- Choosing a step opens that method's pattern on that object, through its archetype, exactly as from the object's own card, with the view still underneath; the Alert closes. Choosing an Add opens the create form (Fill in), with the object it goes inside already given, as from that object's tab. Closing the Alert leaves the steps; To do still holds the work.
- When the change opens nothing to the person, the spinner line goes away and the Alert says only what changed. A failure to find next steps is not shown as an error: the line goes away.
- On a phone, each step's button and its reason stack, full width, so each is easy to tap; each piece of work handed on wraps, never clips.

The components these patterns need, such as Modal, Form, Description list, Alert and Wizard, join the catalog as each archetype is built.

**Confirm and Fill in, step by step:**

1. On a To do card, each task waiting is a button named for the method. Tasks whose archetype is not built yet are shown as text.
2. The button opens the use's dialog (S1, S2).
3. Fill in shows one field per input, with the input's choices and default from the gateway. Confirm shows no fields.
4. The preview (S4), then the commit button and Cancel (S5, S6).
5. After the commit (S8), To do refreshes.

**Compare and decide, step by step:**

1. The task's button on a To do card opens the pattern in place of To do (S1, S2).
2. A select offers the objects that qualify for the method's object input, from the gateway.
3. The object and the chosen one appear side by side as cards: their state, properties and links, in the same order on both. Each row whose values differ is marked Different. On phones the cards stack.
4. Below them, the preview (S4), then the commit button and Cancel (S5, S6). After the commit, To do returns (S8).

**Proposals from skills** (platform spec 3.3, Skills), in any archetype's pattern:

- **Where.** When skills serve the method, a Proposed group leads the dialog's body, before the fields: the heading "Proposed by" and the skill's name, then in small text its version and how it ran, "reference procedure" or the model's name; then its reasoning in a sentence or two; then each proposed value as a term and description, the input's label and the value, with the objects it rests on by identifier in small, subtle text. When every value rests on the same objects, they are named once, after how it ran, such as "Version 1.0 · reference procedure · from TS-1".
- **The fields are pre-filled** with the proposed values, as proposals the person may change. A value the person has already entered is never overwritten. An input that is the person's judgment, or a reason, is never pre-filled (platform spec 5.4, Problem classes): its proposal is shown beside it instead, as a Recommendation or a suggested wording (Uses, above), and the Proposed group lists only the values it pre-fills.
- **While it is worked out,** a small spinner and "Working out a proposal…" stand where the group will be, and the fields stay usable. When there is no proposal, or the skill could not run, the group is left out, or one quiet line says why.
- **In Compare and decide,** the recommended object's card carries a "Recommended" label beside its identifier, and its card is outlined in the brand border color (the catalog's Card isHighlighted), so it stands out in the row of cards without hiding the others. A Recommendation group, the skill's reasoning, sits between Side by side and Decide. The choice is pre-selected with the recommended object. The rationale stays empty: it is the person's own words. The commit button reads, as before, the decision with the chosen object, such as "Select SSC-3".

**Change sets** (platform spec 3.7, Structure evolution). A change set and the structure it changes are objects, so they use the patterns every object uses: no admin screens. Three things are particular to them:

- **Impact, in the preview.** The preview of Propose, Approve, Apply and Roll back adds, after What will change, an **Impact** group in this order: What changes in the structure, one line per operation, such as "Study Scenario status: adds on hold"; Objects that move, by identifier with the old and new value, or "None"; Objects that would no longer conform, by identifier with the reason, as a danger alert when there are any; and What refers to it, each method, rule, metric, role, skill and title by name, in small text. The commit button stays disabled while any object would no longer conform. Under it, in small, subtle text, the ontology's version now and after, such as "Life sciences ontology 0.1.0 → 0.1.1".
- **An overview is seen as one.** On a change set that changes an overview, an owner of its type has **See the overview**, a small secondary button beside the title: a dialog with the guidance and why each question is asked, beside the overview on an object they choose, As drafted or As it is now (section 4.4, Changing an overview). It decides nothing: approving stays the method it is.
- **Drafted in the chat.** When the model drafts a change set, the chat answer shows the draft as a card, its identifier and its operations, with the impact's counts, and a primary button, Open the change set, that opens it in the object panel to review and propose. The chat never proposes, approves or applies.

**Review and sign, step by step:**

1. The task's button on a To do card opens a Wizard in a modal (S1, S2).
2. **Review**: any inputs, where a person input is fixed to the person signing, then the preview of what will change and what will be recorded for later, or the reasons it cannot run. Next stays disabled until the preview is ready.
3. **Sign**: the signer's name, the meaning of the signature, and that the date and time are recorded when they sign. Where the practice words the statement itself (platform spec 3.3, The notary practice), "You affirm" and the statement follow the meaning; where the statement is the meaning, it is shown once. Where a practice runs, "Signing practice" comes last, with its name and version, such as "Notary, version 1.0", and ", pinned" where it is pinned. Where others sign too (platform spec 3.3), "Signed already" names each earlier signer with the date, and "Signs after you" names each later role; the first signer is told that nothing changes until the last of them has signed. Until the identity provider exists, the person types their full name, and a warning says the signature is a development signature, not a valid electronic signature.
4. The final button (S5) stays disabled until the typed name matches. Back returns to Review; Cancel (S6).
5. After the commit (S8), the success Alert also says the change was signed and by whom. Where the change still waits for another signer, the Alert is informational instead: its title says it is signed and waiting, and it names the signing request and the role it waits for, and says nothing has changed yet.

**A signing request's page** adds, in its overview, **Signatures**: one line for each signer in order, with the name, date and meaning of each who has signed, and the role and meaning of each still to sign; how long it has waited, in days, with the limit where there is one; and a link to the object it is on.

**Review a draft, step by step:**

1. The method's button on a card opens the pattern in place of the view (S1, S2).
2. The gateway is asked for a draft at once. While the model writes, a spinner says it is drafting and with which model.
3. The draft appears under a label saying it is a generated draft, not yet reviewed (rule 5), with the model that wrote it, when, and the objects it was given. If no model is connected, or the model declines, the reasons appear instead.
4. **Accept** (primary) commits the method with the draft's text. **Edit** makes the text editable; Accept then commits the edited text, and the outcome says it was edited. **Discard** records the draft as discarded. **Back** returns without deciding, and the draft is never used.
5. After Accept or Discard, the view returns with an Alert: what changed, who accepted it and that it came from a generated draft, or that the draft was discarded.

**Start and track, step by step:**

1. The method's button on a card opens a small modal (S1, S2).
2. Any inputs, then the preview (S4): what starting the run changes now, and what the run will do in the background, said plainly as work that starts when they press the button.
3. The start button (S5) and Cancel (S6).
4. Once started, the modal shows the run: a Progress bar with its status, and that the person can close the modal and keep working, because Notifications will tell them when it ends. Its button is Keep working while the run goes on, and Done once it ends; neither stops the run.
5. When the run ends while the modal is open, it shows the outcome: what was found and created, or why it failed.
6. Closing the modal returns to the list, with an Alert saying the run started or how it ended. The object's card shows the run while it is running.

**Setting a process aside, step by step** (S7): every pattern has a **Minimize** button: a minus icon with the tooltip and name Minimize, immediately left of a modal's close button, or at the right of a page pattern's title. It is in the same place for every archetype. It sends the process to the dock with everything given so far, and returns the person to the view underneath. Starting another process, or restoring one from the dock, minimizes the one in front the same way. Progress in the dock comes from the archetype:

| Archetype | Progress |
|---|---|
| Confirm | Ready to confirm, once the preview is ready |
| Fill in, Compare and decide | Fields given out of fields needed, then Ready to commit |
| Review and sign | Fields given, then Ready to sign once the preview is ready |
| Start and track | Not started; then the run's own status and progress |
| Review a draft | Drafting; Draft ready; Editing |
| Creating and editing | Choosing how to start; Reading your document; Read, ready to review; then required fields given out of those needed, then Ready to save |

**Creating and editing is set aside the same way.** Its entry is named Edit and the identifier, or New and the type, then a colon and the new object's name once it is given, such as "New Check: Weekly review". New always starts a new one, so several of a type can wait at once; Edit on an object already being edited brings that one back. While a document is read, the person can minimize it and carry on: the reading goes on, and its entry says when it is ready to review. An edit that comes back takes in what has changed on the object since, except in the fields the person changed. A document chosen but not yet read is not kept across a reload, as it is too large to keep on the device: the person chooses it again.

**Overlays in the catalog preview.** Components that open over the page, such as Modal, are validated like every other entry, but the catalog preview describes them in words instead of opening them. They can be tried from To do.

### 5.2 View spec

The Compose agent emits a view spec: a tree of catalog components. Nothing else reaches the screen.

```json
{
  "pattern": "primary-detail",
  "because": "Drug Safety Physician opened a Safety Case in triaged",
  "root": {
    "component": "Drawer",
    "children": [
      {
        "component": "DescriptionList",
        "bind": "case:SC-0007",
        "props": { "fields": ["seriousness", "expectedness", "causality"] }
      },
      {
        "component": "Button",
        "props": { "variant": "primary", "label": "Assess" },
        "action": { "method": "Assess", "target": "case:SC-0007" },
        "because": "Assess is valid: workflow is triaged"
      }
    ]
  }
}
```

- `component` must exist in `components.json`. Props must validate against its schema.
- `bind` points to a graph object. Data is read through the gateway, never embedded by the agent.
- `action` names an ontology method. The gateway checks it again on commit.
- `because` records why a node is there. It powers "why am I seeing this" (platform spec 5.4).
- `field` binds a form control to one input of the method being composed, by the input's name. The renderer keeps the value; the view spec never holds it.
- `intent` gives a button its role in an interaction: `submit` commits, `cancel` closes without changing anything, `edit` makes generated text editable, `discard` records a draft as discarded, `minimize` sets the process aside in the dock, and `expand` gives a modal the whole screen, or its size back (5.1, Taking the whole screen). On an Alert, `dismiss` gives it a close button that puts it away (5.1, After every commit); nothing else takes it, and an Alert takes no other.
- A selectable Card with a `field` and a `value` works as one of a set of radio buttons: choosing it sets the field to its value.
- A Checkbox with a `field` and a `value` is one of a set: its field holds the chosen values separated by spaces, and checking or clearing it adds or removes its value.
- `fills` gives a Button or a Card a field and a value: choosing it puts the value in the field, as Use #XXXXXX does under a refused brand color (5.1, A variation's form), or as a vital sign opens the objects it counts (4.4, The briefing). A Card is chosen anywhere, and its title is its button.
- `framesLook` draws a node in a frame of its own, in light or dark mode, in the look whose stylesheet the host gives; the frame is inert, a sample (5.1, A variation's form).

The renderer validates the view spec, maps each node to its PatternFly component and renders it. An invalid spec is rejected and logged, never partly drawn.

### 5.3 Renderer

- Validates the whole view spec against the catalog before drawing anything, including that its pattern exists in `patterns.json`.
- Maps each node to the PatternFly export named in its catalog entry. Nothing outside the catalog can be drawn.
- Gives form controls the ids PatternFly needs, so labels stay connected to their inputs.
- Runs a node's `action` only through a handler supplied by its host. With no handler, nothing runs.
- Resolves `bind` through the gateway. Until the gateway exists, bound nodes render with the props in the view spec, and the host shows the binding.

### 5.4 Catalog preview

A page at `#/catalog` shows the whole catalog so people can review it on any device.

- It is itself a view spec, built from the catalog data with the card-view pattern and drawn by the renderer. No part of it is hand-built UI.
- It shows every component, grouped by level: purpose, when to use and avoid it, responsive behavior, accessibility notes, and each example drawn live, with its binding, action and reason shown as text. It also lists the tokens and their uses.
- Examples are not connected to the gateway. Actions do not run and bindings are shown, not read.
- It is tested at 320px, md and xl, with an accessibility scan in a real browser.

---

## 6. Rules for Agents

1. Use only components and patterns in the catalog. Ask for a catalog change rather than inventing a component.
2. Use tokens, never raw colors or sizes. The brand's palette is set in the catalog, never in a view.
3. Every interactive node has an accessible name. Every generated view meets WCAG 2.2 AA (platform spec section 7).
4. Show status with PatternFly's status colors and an icon or text, never color alone.
5. Generated or AI-drafted content is marked as such until a human accepts it.
6. Every view works from 320px up with no horizontal page scrolling (section 4).

---

## 7. Open Questions

- Which of PatternFly's charts does Figures (5.1) need in the catalog for change over time: its line, axis and threshold? Shares and parts need only the bars already there, so they were built with them.
- Are a briefing's tiers enough at three quarters' width, or should a long one offer its tiers as jump links?
- How small can the component subset be while still covering every journey?
- Should the platform add its own composites (for example, a state-transition preview) to the catalog?
- Settings opens a menu; does it later need its own page?
- Which events besides a run ending should notify a person, such as work assigned to them, and may they choose how they are notified?
- Should Automatic follow sunrise and sunset at the person's location instead of fixed hours?
- Where do a pattern's actions sit, and in what order (S6)? Until it is stated, PatternFly's placement for each surface applies.
- Which uses beyond those built does each pattern need, such as Acknowledge (OK alone), Attest (the action names what is vouched for), an irreversible commit (it says the change cannot be undone) and Hand off (it names who receives the work), and which contribution can each method drop to when a model can fill its inputs from context?
- Third-party components, such as a data grid or a Gantt chart, styled from a variation's tokens: a later stage, which will change the rule that UI comes only from PatternFly, through the catalog.

---

## 8. Version Log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-08 | Chose PatternFly 6. Defined atomic mapping, run-time catalog, pattern selection rules and view spec. |
| 0.2 | 2026-11-08 | Reframed for platform development. Renderer is maintained, not disposable. Added the WCAG 2.2 AA requirement to rule 3. |
| 0.3 | 2026-11-08 | Added Responsive Design (section 4) and the chrome definition. Renumbered later sections. Added rule 6 and two open questions. |
| 0.4 | 2026-11-08 | Visual style is PatternFly's default. Product name is LS&H. Catalog is curated by hand and checked by tests; added entry contents, prop convention and growth by level. Closed two open questions. |
| 0.5 | 2026-11-08 | Added the renderer (5.3) and the catalog preview (5.4). Added Card, CardTitle and CardBody and the card-view pattern, which the preview needs. Clarified the label exception. |
| 0.6 | 2026-11-08 | Added light and dark mode (4.2): automatic by time of day, with a Light or Dark override in a Settings menu. Tests run in both modes. |
| 0.7 | 2026-11-09 | Chrome gains the sidebar: generated navigation, open from xl up and a drawer below. Profile shows the person and role, with a development persona switcher. Added To do and object lists as card views (4.3). |
| 0.8 | 2026-11-11 | Compose uses the pattern of the method's interaction archetype: one surface and pattern per archetype, full screen on phones; fields derived from input kinds; the same ending after every commit. |
| 0.9 | 2026-11-11 | The view spec gains `field` and `intent`. Confirm and Fill in specified step by step. Overlays are described, not opened, in the catalog preview. |
| 0.10 | 2026-11-11 | Compare and decide specified step by step. Previews show pending work as later work. |
| 0.11 | 2026-11-11 | Review and sign specified step by step: a Wizard with Review and Sign steps. |
| 0.12 | 2026-11-11 | Start and track specified step by step: a modal to start, then the run's progress and outcome. Notifications opens a notification drawer with an unread count. Object list cards offer the methods the person can run now and show runs in progress. Closed the question of what notifications open. |
| 0.13 | 2026-11-12 | Review a draft specified step by step: a page that asks for the draft at once, shows it marked as generated with its model and sources, then Accept, Edit, Discard or Back. The view spec gains the `edit` and `discard` intents. |
| 0.14 | 2026-11-12 | Added the process dock to the chrome (4.1), the To do summary with counts and work by type and stage (4.3), and setting a process aside with progress by archetype (5.1). The view spec gains the `minimize` intent and selectable cards bound to a field. |
| 0.15 | 2026-11-12 | A deadline already past is labeled Overdue since, as a danger, not Due, as a warning. |
| 0.16 | 2026-11-13 | Added the search field to the sidebar and the search page (4.1). |
| 0.17 | 2026-11-13 | Cards lead with the identifier and type in small text, then the object's title as their heading. Minimize is a minus icon left of the close button, or right of a page pattern's title. |
| 0.18 | 2026-11-13 | Search page says who understood the query, the model or the ontology, and shows Yours for the person's own objects. Suggestions under the field come from the ontology reading. |
| 0.19 | 2026-11-13 | Product name LS&H Ecosystem, centered with the menu button. The page owns its base text color, background and font, so an embedding page cannot override them in dark mode. A gutter under At a glance and above the dock's heading. |
| 0.20 | 2026-11-13 | Search moves from the sidebar to the masthead, left of the icon buttons; below md it is an icon button that opens the field under the masthead. Matches show in a raised panel. More space above the dock's heading. |
| 0.21 | 2026-11-14 | Inter replaces the Red Hat typefaces for headings and body, through PatternFly's two font-family tokens, bundled rather than loaded from a font service. |
| 0.22 | 2026-11-14 | Card surface: the content area takes PatternFly's secondary background and cards a small shadow, for more contrast between cards and the page. |
| 0.23 | 2026-11-14 | Card surface made subtler: the content area halfway between the chrome's gray and the card surface, no border around it, and a lighter, shallower card shadow. |
| 0.24 | 2026-11-14 | The menu button is two lines that turn into an X while the sidebar is open, instead of PatternFly's hamburger with an arrow. |
| 0.25 | 2026-11-14 | Added the object panel (4.4): cards open their object in a side panel, three quarters of the content area and expandable to all of it, with a header of identity, state and methods, then tabs for the overview and each many-valued relationship end. Moving in slides the current object out; Back steps out one at a time; Close ends the panel. |
| 0.26 | 2026-11-14 | Notifications is a plain icon button like Settings and Profile. Object lists show cards or a list, with a list bar: select mode with a round select control on cards, checkboxes on rows, one raised method per row and the rest in a … menu, and batch actions for the methods every chosen object has. The To do summary is its count tiles only. |
| 0.27 | 2026-11-14 | The list bar follows Gmail's: PatternFly's bulk select checkbox with its menu and count at the start, the chosen objects' actions as plain buttons after a divider, extras in a … menu, and the view toggle at the end. Select and Done selecting are icon buttons. |
| 0.28 | 2026-11-14 | The list view is a table: checkbox, identifier, title, type when mixed, status labels, one column per state dimension with plain values, and actions. Wide tables scroll sideways inside themselves. |
| 0.29 | 2026-11-14 | Card view's select mode starts from a Select link and ends with a Done link; between them the bar is the same as List's. |
| 0.30 | 2026-11-14 | A batch runs together, or one after another as a Wizard with a step per object and a Review, when some input is about each object. |
| 0.31 | 2026-11-15 | The search field takes a search or a question, "Search or ask". The search page leads with the model's answer in a card, with the objects it cites as links and then as an object list; an answer that asks for more, or cannot be given, is an info alert. |
| 0.32 | 2026-11-15 | On touch screens, text fields use the large body size, 16px, so phones do not zoom in when one takes focus. Pinch zoom stays. |
| 0.33 | 2026-11-15 | To do opens with a greeting for the person chosen in Profile, by time of day and first name, chosen by the date so it holds all day, with a line saying how much waits for them and in which role. |
| 0.34 | 2026-11-15 | The masthead's search field becomes an Ask button, a pair of speech bubbles, that opens a chat panel built from PatternFly's chatbot: docked at the right beside the page from lg up, over it below lg and full screen on phones. It holds one conversation per person, answers with the objects cited as sources, falls back to search with a link to the search page, and starts agentic sessions in time. |
| 0.35 | 2026-11-15 | The chat panel follows the visual style: a chrome panel with a header lined up with the masthead, the conversation on the inset content surface, the person's messages and cards on the card surface with the card shadow, the welcome set as To do's heading, and the message bar as a standard field. No brand-colored fills, borders or floating shadow. |
| 0.36 | 2026-11-15 | The chat's welcome is its own, "Search or ask anything", not To do's greeting. Ask about this: a speech-bubble button on every card, list row and object panel starts a conversation about that object, led by its card with its methods, with prompts and a message bar about it. The view spec gains `asks`. |
| 0.37 | 2026-11-15 | Every Ask about this, and New conversation, starts a new conversation; earlier ones are kept, newest first, in the chat's conversation history drawer, named for their object or first question, searchable, and restored when chosen. The history is the person's own and kept for the session only. |
| 0.38 | 2026-11-15 | Signing in: PatternFly's Login page with Sign in with Google, a refusal shown on it; Profile shows the signed-in account and Sign out, and the persona switcher only in development, previews and demo deployments. |
| 0.39 | 2026-11-16 | Anticipation first: on cards and list rows, Ask about this follows the method buttons, last in their row, as the free-text way forward when the anticipated methods miss. It leaves the card's header. |
| 0.40 | 2026-11-16 | On list rows, Ask about this sits at the right end of the actions column, so it lines up down the list, still after the methods. |
| 0.41 | 2026-11-16 | The object panel's tabs list their objects as object lists like any other, with the list bar and the choice of cards or a list. Expanding the panel covers the sidebar too, so a destination is never chosen behind it; Restore, or opening the sidebar, brings the sidebar back. An object opened from the page always opens at three quarters, as in Notion; Expand is no longer kept on the device. |
| 0.42 | 2026-11-20 | An input that takes many values from a scheme gives a group of checkboxes; a Checkbox bound to a field adds or removes its value. |
| 0.43 | 2026-11-20 | Set actions in the list bar, before batch actions: the set methods the selection qualifies for, each opening its pattern once for the whole selection. Compare and decide over a set: the objects as columns, the comparison's rows first. |
| 0.44 | 2026-11-20 | The list bar's shadow shows only once the list has scrolled under it. |
| 0.45 | 2026-11-20 | New and Add at the end of the list bar, Edit in the object panel's header, and the create and edit form: required fields first, then Optional, as Fill in. |
| 0.46 | 2026-11-20 | Home replaces To do as each person's homepage: Your world (metric tiles with health), Where things stand (a thin segmented lifecycle bar per type, figures beside it, one shared scale), then Your work (the To do summary, keeping up, the list). |
| 0.47 | 2026-11-21 | A metric tile links to its objects, on a page of their own under the metric's name, description and health. |
| 0.48 | 2026-11-21 | Ask about the chosen: once objects are chosen in a list, the list bar ends with the Ask speech bubbles, after the set and batch actions, opening a conversation about all of them, led by a compact card for each, up to ten. |
| 0.49 | 2026-11-21 | When no batch action applies to all the chosen objects, the list bar no longer says so; Ask about the chosen stands alone after the divider. |
| 0.50 | 2026-11-21 | Where things stand: the legend's markers are small circles, not squares, so they are not mistaken for the bar's segments. |
| 0.51 | 2026-11-21 | Your world: a metric tile that counts objects is clickable as a whole, its title the link, in place of a View link. |
| 0.52 | 2026-11-21 | Profile: choosing another person or role opens their Home, so no one is left on a page that does not apply to them. |
| 0.53 | 2026-11-21 | Spacing and grouping (new section 4.5): three distances, group, peers and section, so headings sit nearer what they head; a legend close to its bar; metric tile labels aligned along a row; optical alignment of a lone icon button; fair targets for checkboxes and radios. On phones, wrapping instead of clipping: dialog titles and buttons, list bars, the product name over two lines, even menu margins, stacked radios, a thin object panel head; a list bar that drops its stranded divider and its New and Add while objects are chosen; denser cards in the chat for the chosen. |
| 0.54 | 2026-11-21 | Brand logo (4.1): a branded deployment's masthead shows the parent brand's own mark and wordmark as approved image files named in configuration, with light and dark variants, never redrawn or retyped, falling back to the product name as text when none are configured or a file cannot load. |
| 0.55 | 2026-11-21 | Brand logo (4.1): the brand's own mark as an image, cut from its combined logo file with its paths unchanged, then the product's short name as live text in the platform's typeface, since the brand's lettering has no H or &. The accessible name is the full product name. |
| 0.56 | 2026-11-21 | Brand logo (4.1): one image, the brand's mark with the product's short name in the brand's lettering, as supplied; viewBox cropped, paths unchanged, with a reversed copy for dark mode. It replaces the mark-and-text lockup of 0.55. |
| 0.57 | 2026-11-21 | Tiles follow the room they have: four across only where each gets about 150px, else two, measured on the area, not the screen, so the select circle never falls past a tile's edge beside an open chat. A list bar stands 16px clear of its list. |
| 0.58 | 2026-11-21 | A page opened from a Home tile begins with a Back to Home link, with a left arrow, above its heading. The view spec gains `goes` for such in-app links, and the Button's icons gain a left arrow. Text in a row of items carries no paragraph margin, so a count and its health label share one center line. |
| 0.59 | 2026-11-21 | Where things stand: each row's name is a link to that type's list of objects, with a small chevron after it. The view spec gains `lists` for a Title or Button that links to a type's list. |
| 0.60 | 2026-11-21 | A type's list page, such as the one a Where things stand row opens, begins with a Back to Home link, with a left arrow, above its heading, like a metric's page. |
| 0.61 | 2026-11-21 | A comparison's commit button names the decision, not the comparison: "Select", then "Select SSC-3" once one is chosen. |
| 0.62 | 2026-11-22 | Identifiers are quiet in list views: a card leads with its title, with the identifier in small, subtle text at the end of its state row, or, in a list of several types, on the line of the type's name above the title, which is shown only then; a table has no Identifier column, the identifier following the title. A type's name wherever shown for one object, including the object panel's header, links to that type's list, and from the panel closes it. |
| 0.63 | 2026-11-23 | The type's name links to that type's list only in the object panel's header. On a card, and in a table's Type column, it is plain text: choosing a card anywhere, its type's name included, opens the object. |
| 0.64 | 2026-11-23 | Proposals from skills: a Proposed group leads a method's dialog with the skill, its version and how it ran, its reasoning and each proposed value with its sources; fields are pre-filled. In Compare and decide the recommended card is labeled Recommended and outlined, the choice pre-selected, the rationale left to the person. |
| 0.65 | 2026-11-23 | Change sets: their impact in the preview (what changes in the structure, objects that move, objects that would no longer conform, what refers to it, the version before and after) and a drafted change set as a card in the chat. No admin screens: the structure uses the patterns every object uses. |
| 0.66 | 2026-11-23 | Choose an object built: a search field above a select of the objects that qualify, each by identifier and title, narrowing as it is typed. An empty object list still offers New. A value's own line breaks are kept. |
| 0.42 | 2026-11-16 | Counts name what they count: a count of one type's objects uses the type's name, such as "12 patients", never "12 objects". |
| 0.67 | 2026-11-23 | Restored from 0.43 on another branch, lost when the branches diverged: in the object panel, Ask about this leaves the top bar and comes last in the header's row of methods and Edit, or alone there when there are none. |
| 0.68 | 2026-11-23 | Restored from 0.44 on another branch, lost when the branches diverged: the object panel shows the object's journey under its header, as PatternFly's progress stepper, with passed, current, to come, skipped and exit stages, vertical below md. The catalog gains ProgressStepper and ProgressStep. |
| 0.69 | 2026-11-23 | Starting points: when a skill names the ways to begin creating a type, New opens on a choice of cards, one per starting point; those not yet available are shown with Coming soon and why; Continue opens what the chosen one begins, such as the create form. |
| 0.70 | 2026-11-23 | Card select mode ends with Stop selecting, a × icon button first in the list bar before the selection control and its count, as in Google Drive and Photos, in place of a Done link at the bar's far end. Select none keeps select mode. |
| 0.71 | 2026-11-24 | A count standing alone as a line has no full stop, and metric counts name their type like any other. A list's title is the type's plural name even when the type is not in the person's navigation. |
| 0.72 | 2026-11-24 | Profile's persona list is grouped by the work domain each role is mainly in, a heading per domain, Structure last. |
| 0.73 | 2026-11-25 | Every card names its type above its title, as plain text, with the identifier at that line's end, in a list of one type as much as of several. |
| 0.74 | 2026-11-26 | Outside agents in the object panel: an Activity tab on an agent's page, with its commits and proposals and its reads; a value an outside agent wrote says so. |
| 0.75 | 2026-11-27 | Spacing: the navigation stays together at the top of the sidebar however tall it is, as Safari on iPhone had spread its items apart. |
| 0.76 | 2026-11-27 | The list bar takes the surface it sits on, the object panel's in the panel, so it is not a dark strip there in dark mode. |
| 0.77 | 2026-11-27 | The greeting's count of items is a link to Your work, further down Home: it scrolls there and moves focus to the heading. |
| 0.78 | 2026-11-27 | A chat conversation can be set aside like a process: Minimize in the chat's header, left of Close, sends it to the dock, where it waits beside processes with what it is waiting for in words. Several may wait; restoring one leaves any process in front where it is; they are kept for the session only. |
| 0.79 | 2026-11-28 | Previous and Next in the object panel's top bar step through the list the object was opened from, in its order as seen, without closing the panel. |
| 0.80 | 2026-12-12 | The catalog moves with the PatternFly pack, to `packs/patternfly/catalog/`; the pack also holds the validator and the renderer. |
| 0.81 | 2026-12-12 | Many hats (platform spec 0.50): Profile shows every role the person holds, as role or variant, with no role to choose; the people list shows each person's roles; the greeting names all the person's roles. |
| 0.82 | 2026-12-12 | Who changes access (platform spec 0.51): Profile shows the roles a person holds today, from their holdings in force; the people list ends with the platform's own domains, Access and Structure. |
| 0.83 | 2026-12-12 | Changing what a holding grants (platform spec 0.52): an input of permissions gives checkboxes, checked for what the holding grants now, grouped by object type with the types it reaches first. |
| 0.84 | 2026-12-12 | An input of permissions shows the types the holding acts on; those it only reads, and those it does not reach, are each collapsed in an expandable section, which joins the catalog. |
| 0.85 | 2026-12-13 | From permissions to roles (platform spec 0.54): a role match's input of permissions starts from reaching every type that holds no personal data, collapsed as the types it only reads. Profile's people list ends with the people who hold no role today, under No role yet. |
| 0.86 | 2026-12-13 | Importing from another system (platform spec 0.55): an input that takes a file gives PatternFly's File upload, one file, which joins the catalog. |
| 0.87 | 2026-12-13 | Next steps (platform spec 0.57): offered in the success Alert after a commit, where the person is. A spinner while they are found, then up to three link buttons named for the method and object, each with why, marked with the AI cue and the model when a model chose them; choosing one opens its pattern on that object. Nothing is shown when the change opens nothing. The Continue row, which had come loose below the dock's progress table, is back in the core loop table. |
| 0.89 | 2026-12-14 | Brand color (section 1, Visual style): Medidata green, #007B5F, replaces PatternFly's blue brand wherever PatternFly uses it, the primary button, the secondary outline, links, selected controls, the focus ring and the brand border, through PatternFly's palette tokens only, with lighter tints in dark mode, their values kept in the catalog (5) as the one exception to tokens without values; status colors stay PatternFly's. Brand logo (4.1): Medidata's wordmark, with a white copy for dark mode; the logo link is named in configuration, beginning with the words the logo shows, "Medidata LS&H Ecosystem". |
| 0.90 | 2026-12-14 | Next steps (platform spec 0.58): an Add step is named for the type and the object it goes inside, such as "Add Visit to PT-08", and opens the create form there. Handed on follows the next steps in the outcome's Alert, set apart, as plain text: the work, who holds it and, when a rule stops the person, why; work nobody holds carries a warning icon. |
| 0.91 | 2026-12-14 | Brand color (section 1, Visual style): charts that run a ramp, such as Where things stand's lifecycle bars, take the brand's greens in place of PatternFly's blue, through PatternFly's chart green tokens, in each mode. Ask's speech bubbles are in the brand icon color wherever they appear, setting the way into the AI apart from the plain icon buttons. |
| 0.92 | 2026-12-14 | The masthead's Ask goes back to the regular icon color, like its sibling icon buttons; Ask about this keeps the brand icon color after an object's actions. The process dock can be collapsed: its heading, with the count, is an expandable section toggle, kept on the device; collapsed, only a slim heading bar shows, and setting more aside does not reopen it. |
| 0.93 | 2026-12-15 | Talk it through (section 5.1, platform spec 0.59): a page titled with the method and the object, made of PatternFly's chatbot components laid in the page: the skill's questions as bot messages with the robot avatar and why each is asked, quick responses "I don't know" and "Give me an example", a Message bar, Minimize to the dock with "N questions answered", kept on the server; then Review a draft on the same page, marked Suggested by AI, each part with its source sentence and whether it was added, changed or removed. |
| 0.94 | 2026-12-15 | Translucent surfaces (section 1, Visual style): cards, dialogs, menus, popovers and the sticky list bar as frosted glass (the object panel opaque, with the edge), with a brighter hairline edge, a top highlight and a soft lifting shadow, over a brand-tint wash in the content area; opaque without backdrop blur or with reduced transparency. Room inside containers (4.5): padding at 110% of PatternFly's, distances between things and radii unchanged. |
| 0.95 | 2026-12-17 | Preview in the object panel's header (section 4.4, platform spec 0.64): a secondary button with an external link icon, after Edit, for an object holding a world description; it opens the preview world in a new tab, with a spinner while it is built and a danger Alert with the reasons when it cannot be. |
| 0.96 | 2026-12-18 | Talk it through (section 5.1): a proposed world description is read in the person's terms, a section for each of its parts, never as its form; a part's source shows as its quote only where found word for word in the person's answers. |
| 0.97 | 2026-12-18 | Brands (section 1 and 4.1, Brand logo): the design system holds brands, a product name, logo and color each, and a world names the one it is shown in (platform spec 0.66). Tapestry is the platform's own and the Studio's, in magenta #D6006F with its ramp, and its wordmark drawn from Inter SemiBold, set tight and spaced by eye, at 80% of the logo height; Medidata's green and logo are the life sciences world's. |
| 0.98 | 2026-12-18 | The sidebar lists the person's object types as one flat, alphabetical list after Home, with no domain headings (platform spec 0.67). |
| 0.99 | 2026-12-19 | Variations (section 1, Visual style; platform spec 0.68): a look made in the Studio sets a brand, a typeface, corner radius, density and surfaces, and nothing else; its palette is derived from one color in OKLCH, the steps fixed by matching the Tapestry and Medidata ramps, which are then derived too; every contrast pair is checked and a failing color refused with the nearest that passes; a stylesheet of token values, made ahead. Three ways in to Talk it through (section 5.1), assumptions first in Review a draft, and the variation's form with its live preview. Third-party components named as a later stage. |
| 1.0 | 2026-12-19 | A create form's many-valued link (platform spec 0.69, 5.3) is a group of checkboxes, one per object it may name, like an input of many values. Proposed joins are reviewed part by part, as a world description is (section 5.1, Talk it through). A commit that stopped short at a refused effect shows a warning Alert with the reasons. |
| 1.1 | 2026-12-19 | Three ways in (section 5.1, Talk it through; platform spec 0.70): nothing is asked of the model until a way is chosen, Draft it waits for text or a file, Start begins help, Upload is hidden where the model does not read documents, and File upload's `accept: "pdf"` refuses any other file, naming it. Assumptions settled through buttons that name their part (view spec `settles`): Accepted labels, changed ones leave the list, the Message bar returns while the skill asks about them, and Accept waits until each is settled. Catalog 0.20. |
| 1.2 | 2026-12-19 | Variations' palette, built (section 1): which step goes where; the fitted steps, in OKLCH lightness and share of chroma, where steps 300 to 500 sit below the default and every other step at a fixed lightness; Tapestry's and Medidata's ramps, chart ramps and contrast figures restated as derivation gives them, with PatternFly's surfaces named and the dark-mode figures corrected; the pairs checked, with link hover in both modes, and the nearest color keeping hue and chroma. |
| 1.3 | 2026-12-19 | A variation's form, built (section 5.1): the sample in light and dark one above the other, as the right half of a large modal is too narrow for two; what each sample shows; drawn in an inert frame of its own (view spec `framesLook`), since a look reaches PatternFly's semantic tokens only from a root; the swatch is the field's value; the color checked once it has six digits, refused through error helper text with Use #XXXXXX (view spec `fills`); the logo held as the SVG's text; text a shape keeps to 100 characters or fewer, such as a product name, asked for on one line. Catalog 0.21: Helper text and Helper text item, which a Form group accepts with a Button; Text input `swatch`; File upload `accept: "svg"`. |
| 1.4 | 2026-12-19 | Talk it through (section 5.1) is a large modal, not a page: it opened over the content with no close button and read as the page itself. Its title and object in the modal's header, Minimize beside the close button, which ends it as Back does; the conversation is kept, so the method carries it on. |
| 1.5 | 2026-12-20 | Brand logo (4.1): the browser tab is titled with the product name the page is shown as, the brand's or the look's, never a fixed label. Platform spec 0.73. |
| 1.6 | 2026-12-20 | Brands (section 1 and 4.1): the design system holds only the platform's own, Tapestry; a world's brand is a look it carries, its logo with an optional dark copy, so Medidata's brand, ramp and logo leave the design system and the app for the life sciences world's look. Platform spec 0.74. |
| 1.7 | 2026-12-20 | Talk it through (5.1): a world description's access parts, personal data, sensitive details, scope, signatures, what a change records and who may not make it, what a role sees and where a person is assigned, are read where they belong, in its things, changes, roles and people, and a widened role's details it sees in the joins. Platform spec 0.76. |
| 1.8 | 2026-12-21 | The platform's own brand is Pablo (`pablo`) (section 1, Brands; 4.1, Brand logo): the wordmark is redrawn as "Pablo" from the same Inter SemiBold outlines, its pairs spaced by eye (Pa −60, bl +10), at 63% of the lockup's height so its letters stay the size they were. Applies to platform spec 0.78. |
| 1.9 | 2026-12-21 | A web address in an object's overview is a link to it (4.4, Overview; platform spec 0.80, Within an object): the address as an inline link with an external link icon, opening in a new tab, said to assistive technology too, breaking anywhere when too long for its column. Only an http or https address is a link (view spec `visits`); any other reads as text. |
| 1.10 | 2026-12-23 | The pattern hierarchy (5.1): every interaction is described at four levels, shared, pattern, use and case, and each rule is written once, at the highest level where it is true. Ten shared rules (S1 to S10) gather what each archetype's pattern repeated: the title, opening over the view or in its place, fields, preview, the commit button's name, Cancel, Minimize, the outcome, generated content and phones. Nine patterns (UI shapes) and twelve uses, each use with its pattern, modifiers (signed, tracked, many, stepped) and the archetype it serves; what each asks of the person, from nothing to their own words. The step-by-step sections refer to the shared rules instead of restating them. Each of the platform's ten problem classes (platform spec 0.82) is drawn by one pattern and use, those not yet built in italics, and an operation broken into steps draws each step by its class's pattern. No behavior changes yet. Open questions: where actions sit and more uses. |
| 1.11 | 2026-12-23 | Problem classes (5.1; platform spec 0.83): Explain why is a Short form whose reason the person writes, with any suggested wording beside it, marked, and Use this; an input that is the person's judgment shows a proposal as a Recommendation beside it, never filled in, and Proposals from skills no longer pre-fill such inputs or reasons; a pick with only one candidate shows no Picker, and the preview says so. |
| 1.12 | 2026-12-23 | Problem classes (5.1; platform spec 0.84): an irreversible commit uses the danger variant only where the change also destroys or removes; steps sharing a surface, such as a reason above the irreversible commit it justifies. |
| 1.13 | 2026-12-23 | Pablo's logo (4.1, Brand logo; section 1, Brands) is its portrait mark, a drawing of a face masked to a white circle, one PNG for both modes at the lockup's full height, in place of the wordmark, whose files and script are removed. A logo that shows no words names its link with the product name. |
| 1.14 | 2026-12-24 | Talk it through (5.1): the guide's questions show Pablo's portrait mark as their avatar, in place of PatternFly's robot, in every world whatever its look, so the person is talking to Pablo. |
| 1.15 | 2026-12-24 | Translucent surfaces (section 1): the content area's brand wash from two corners is removed; the glass sits over the plain content surface. Fields come from the inputs (5.1): a field with nothing to choose from yet says "None to choose from yet" in helper text, so a create form such as New World model opens before there is anything to link. |
| 1.16 | 2026-12-25 | Five uses built (5.1, Uses and Problem classes): Irreversible commit, a warning before the action that the change can't be undone; Give a reason, a text area in the person's own words, never pre-filled, with any suggested wording under it and Use this; and Recommendation, a proposal for the person's judgment shown under its field, never chosen for them. Each serves a problem class in whatever pattern the archetype draws. Suggestions are marked Suggested by AI, or by the skill for a reference procedure. The Proposed group lists only what it pre-fills. The catalog's Form group takes a Flex under its control, for the proposal shown beside it. Done and Needs you built: each notification says which it is, and a Needs you names what clears it, in the notification drawer and in a dialog whose method cannot run. |
| 1.17 | 2026-12-25 | Two uses built (5.1, Uses a problem class adds): Why you're asked this, a collapsed section at the end of a dialog listing each step with why and who chose them, the rules, a pin or a model marked Suggested by AI; and One option taken, a pick filled with the only one that qualifies, said in its helper text. |
| 1.18 | 2026-12-26 | Review and sign (5.1): the Sign step shows the statement the signer affirms where the practice words it, and the signing practice with its version. Platform spec 0.90. |
| 1.19 | 2026-12-26 | Several signers (platform spec 0.91): Review and sign says who has signed and who signs after; the notice after a signature that leaves the change waiting; and the Signatures of a signing request's page. |
| 1.20 | 2026-12-26 | The outcome's Alert can be put away with a close button (5.1, After every commit), the view spec's `dismiss` intent on an Alert (5.2). Each area scrolls by itself (4.5): the page and the object panel no longer scroll together, and the Settings and Profile menus scroll inside themselves at every width. |
| 1.21 | 2026-12-27 | Why a model failed (platform spec 0.92) is shown where its work would be: on a question searched instead, on the search page, and after the next steps. |
| 1.22 | 2026-12-27 | The object panel (4.4) is glass, as dialogs and menus are, of the content area's own surface, with a blur twice as wide since it is read at length (section 1). Its top bar is locked to the panel's top while the object scrolls beneath it, and a list bar in the panel sticks just below it. |
| 1.23 | 2026-12-27 | One primary method (section 4.3): an object's one open main action (platform spec 0.93) is its primary button, first, wherever its methods are shown, the object panel and conversations included; every other method is secondary. Before, only To do's cards had a primary button, the first by name. |
| 1.24 | 2026-12-27 | Narrowing a list (section 4.3; platform spec 0.94): the list bar gains Filter, assembled from the attributes of the listed objects, and Ask about these, the Ask icon that opens into a fixed-width field growing downward, scoped to the list; what narrows the list shows under the bar as labels that can be taken away. The process dock's chevron points the way the dock will move (4.1). |
| 1.25 | 2026-12-27 | The object panel's Overview opens with a briefing in five tiers (section 4.4; platform spec 0.95, section 3.3), and a list of like objects has a summary above its bar whose parts narrow it (section 4.3). Figures (section 5.1): which display each kind of figure gets. None of it is built yet. |
| 1.26 | 2026-12-27 | The briefing on an object's Overview (section 4.4), built for the first slice (platform spec 0.96), with Figures (section 5.1) for counts, shares and parts. A figure opened shows its objects in the Overview's place; past a tier's limit, the rest are behind a link. |
| 1.27 | 2026-12-28 | The briefing (section 4.4) for objects that move along and objects that are relied on (platform spec 0.97): a line for each step open on the object, and tiles for a number of days with its date. Figures (section 5.1): bars for a count in each week or month. |
| 1.28 | 2026-12-28 | The verdict worded by a model (section 4.4, The briefing; platform spec 0.98): its AI cue, the two lines its place holds, and where a failure is told. |
| 1.29 | 2026-12-28 | Changing an overview (section 4.4; platform spec 0.99): its questions beside what they give on a real object, drafted by a model or by hand, sent for approval. A change set that changes an overview shows it (section 4.3). Catalog: GridItem staysInView and Content chartColor. |
| 1.30 | 2026-12-28 | How an overview is used, in the dialog that changes it (section 4.4; platform spec 0.100). |
| 1.31 | 2026-12-28 | Ask in the bar above a list takes the regular icon color, like Filter beside it and the masthead's Ask; on a card, a row and the object panel it keeps the brand color (section 1, Visual style). |
| 1.32 | 2026-12-28 | Filter is over every list, and the summary of a list (section 4.3; platform spec 0.101), built: three parts of a spread before the rest are in Filter, and how a chosen part shows. Catalog: Button isChosen, and ExpandableSection as a heading that keeps whether it is open; tokens for a chosen part's surface and weight. |
| 1.33 | 2026-12-29 | Summary of a list (section 4.3): every figure has its bar first and its words beneath, so the bars of a row line up. |
| 1.34 | 2026-12-29 | Primary methods (section 4.3; platform spec 0.102): every open main action is primary, or two or more equal tasks when none is, and all of them are raised to a list's row. Before, more than one meant none. The summary of a list is laid out by the room it has, in the object panel too. Catalog: Grid isFitted. |
| 1.35 | 2026-12-29 | An amount among an overview's vital signs (section 4.4; platform spec 0.103, section 3.3). |
| 1.36 | 2026-12-29 | Starting points (section 5.1; platform spec 0.104): ways grouped as one choice, templates with their blanks, and a document to upload, in one modal; then Completing a whole, a large modal with the authoring tool's place, the object's fields and every part it brings, each of which can be left out. A way that cannot run says Not available, not Coming soon. |
| 1.37 | 2026-12-29 | Creating and editing (section 5.1; platform spec 0.105) can take the whole screen, with Expand and Restore in the modal's header, and can be set aside in the dock with Minimize like any process, a document still being read carrying on there. Catalog: Modal isFullScreen, the expand intent, the expand and compress icons, and two actions in a ModalHeader. |
