# iOS navigation on scroll

Production keeps native navigation available on every stack. NativeTabs
uses `never`, and the pinned react-native-screens patch sets the iOS 27
navigation item policy to `UIBarMinimizationBehaviorNever`. Both protections
are needed on Duo. Neither changes the system's choice of bar edge.
A clear header uses UIKit blur and a light tint. Pages with pinned controls,
a custom cover or legibility settings retain their own protection.

Test a profile at rest, during a long scroll, and on return to the top.
Check that the portrait stays sharp at rest, Back and Share remain available,
and no empty band or delayed reflow appears. Check all tabs, a pushed bill,
Bills reselect, and the scope picker after returning to the top. Repeat with
horizontal tabs and a legibility setting. See [Duo](./DUO.md).

## Build 97 experiment (off in production)

Development and e2e builds can opt in with
`OPAX_DESIGN_FLAGS='{"fadeBarsOnScroll":true}'` for comparison only.
The remainder describes this older experiment and its test matrix.
Every native stack uses `scrollBarsLayout`. With the experiment enabled,
`ScrollBars` keeps a stable native wrapper
around the screen; changing `headerShown` activates/deactivates the observer
without remounting the page. Navigator shells deactivate their observer and
their leaf screen owns it. Focus and tab reselect restore visible bars.

`ScrollBarsView` in `modules/opax-root-bar` observes UIKit scroll views on a
native display link. It reads offsets, dragging and deceleration without JS
scroll callbacks, gesture interception or replacing list/sheet delegates.
Every 250 ms it discovers newly mounted lists and split panes. This covers
React Native ScrollView, FlatList, SectionList, Animated lists and the native
scroll view underneath a future FlashList. There are no FlashList routes in
this checkout. Programmatic scrolling does not hide bars; reaching the top
does reveal them. The largest viewport is the idle primary scroll view, and
a dragged pane takes ownership while the reader uses it.

The production direction rules are `ScrollBarDirection.hpp`, called from Swift
through a small Objective-C++ adapter. Mobile Jest compiles and executes that
same header using the desktop C++ compiler. There is no JS duplicate of the
algorithm. Travel resets on direction reversal, focus, policy overrides and
inset/layout changes. Top means within 1 pt of rest; down/up travel is 10 pt;
content that overflows its viewport by at most 10 pt stays visible, ignoring
automatic native bar insets when deciding whether content fits. Offsets
are clamped before direction detection, reset and rebase, using the current
range. Finishing a collapse in bottom overscroll, or shrinking the range during
layout, cannot turn the next unchanged sample into upward travel.

The native view animates the navigation bar, tab bar, solid backing and the
outer wrapper of the page's existing bar fade together: 200 ms ease-out to
zero, with hit testing and accessibility elements disabled on fade-out. The
`barsHidden` native view prop also uses this animation. After fade-out,
`setNavigationBarHidden` and `setTabBarHidden` release UIKit's reserved area,
including the Duo side rail. On reveal UIKit restores the native bars and
their automatic insets before crossfading them in over extended content.
The existing first/last-row padding remains. Layout captures each scroll
viewport's origin in window coordinates and its raw content offset, then
restores `oldOffset + newOrigin - oldOrigin` synchronously. Inset changes alone
leave the reading position unchanged. A moved viewport preserves the same
visible content point. The deferred Fabric pass only rebases direction; it
does not replay an old offset over a frame of user scrolling. The Ask composer
is never a fade target.

While collapsed, a scoped native guard intercepts the public
`setNavigationBarHidden:animated:` setter. React Native Screens unconditionally
requests `NO` after title/options updates; the hold keeps the mounted host's
current top screen hidden before UIKit can change safe areas or commit a frame.
It also restores the extended-layout edges that RNS updates before that setter.
No fade, reveal or direction reset runs for these header updates. The weak hold
is cleared before reveal/blur/unmount, and other navigation controllers or a
different top screen pass their original requests through. The ownership
decision and visible-position maths are in `ScrollBarLayout.hpp`, executed by
Jest on Linux alongside `ScrollBarDirection.hpp`.

### Scroll model: defer an unsafe collapse (option a)

There is one top: `rawOffset + currentAdjustedInset.top <= 1 pt`.
`ScrollBarDirection::atTop`, used through `canHide` by both the direction rule
and native visibility eligibility, defines it. No captured inset or alternate
resting reference remains. At inset 24, a status-bar tap, tab reselect or drag
to raw offset -24 is at the top and reveals, even without user-driven travel.

We defer hiding until preserving the current row would also put the offset
below the prospective native top. The removable top space is measured from
the screen's safe-area edge in window coordinates to the container's physical
top, accounting for bars reserved in either the frame or the safe-area inset.
For `82 -> 24`, the 58 pt difference must be scrolled past before collapse:
raw -65 (17 pt from rest) stays visible; raw -10 can hide and remains 14 pt
below the new native top. Eligibility is checked again at fade completion.
This deliberately delays the fade, as Safari does, instead of settling an
invalid offset to -24 and moving a row. The row-preserving layout maths is
unchanged.

Top detection always uses the current inset. Direction travel compares
`rawOffset - viewportOrigin`, clamped to the current native limits, so an
inset-only change or a preserved viewport translation is not an upward gesture.
The movement minimum is `-currentInset - viewportOrigin`: another expression
of the same current native top, never a stored historical top. Downward intent
cannot latch a hidden state while collapse is unsafe, nor hide the bars on a
later idle/programmatic scroll.

The C++ state table runs one geometry through the sequence below, re-hiding
between reveal cases. Every row checks native and direction visibility agree,
current-inset normalization is correct, and chrome adds **0 pt** of movement
to the commanded position. A requested scroll-to-top naturally moves content;
the assertion forbids an additional jump from changing the bars.

| Case | Expected bars |
| --- | --- |
| 17 pt from rest, then 30 idle frames | Visible; collapse deferred |
| Past removable top space, then idle | Hidden |
| 10 pt upward travel | Visible |
| Status-bar scroll to native -24 | Visible |
| Tab reselect to native -24 | Visible |
| Drag to native -24 | Visible |
| Pull-to-refresh above native top | Visible |
| Content shrinks below the viewport while hidden | Visible |
| Content restored without user scrolling | Visible |
| Large-title/inset change with stationary content below top | Hidden |
| Inset change puts content at the current native top | Visible |
| Keyboard appears, or field retains focus after dismissal | Visible |

VoiceOver, Switch Control, text focus anywhere in the window and the software
keyboard keep bars visible. UIKit provides no public Full Keyboard Access
status getter, so **every connected hardware keyboard** keeps them visible,
covering Full Keyboard Access without using a private preference or API.
Reduce Motion uses an 80 ms crossfade; neither mode applies a transform.

Native APIs evaluated:

- [`hidesBarsOnSwipe`](https://developer.apple.com/documentation/uikit/uinavigationcontroller/hidesbarsonswipe)
  controls the navigation bar and toolbar, with UIKit's swipe behavior. It
  cannot synchronize the tab group with these thresholds and crossfades.
- [`tabBarMinimizeBehavior`](https://developer.apple.com/documentation/uikit/uitabbarcontroller/tabbarminimizebehavior)
  and Expo Router 57.0.24's `NativeTabs.minimizeBehavior` minimize the tab bar
  independently. The app always selects `never`.
- [`setTabBarHidden`](https://developer.apple.com/documentation/uikit/uitabbarcontroller/settabbarhidden(_:animated:))
  is available below the app's iOS 18.4 floor and releases native layout space.
- iOS 27's `navigationItem.navigationBarMinimization.minimizationBehavior`
  is set to `.never` while observing and restored on release. It is guarded by
  both runtime availability and an SDK-derived `OPAX_BAR_MINIMIZATION` define,
  like the module's existing iOS 27.1 vertical-edge guard. Installed
  react-native-screens 4.26.0 does not expose this option or hidesBarsOnSwipe.

## Screen coverage

The coverage Jest test parses all JSX native stacks in `src`, including
Filters' re-exported layout, and requires the shared screen layout. No route
with native navigation and a vertical scrolling surface opts out.

| Screen family | Covered surfaces |
| --- | --- |
| Today, Your MP, Bills, Search, Ask | All five tab roots, root reselect, cold/warm links and every pushed page in their shared stack |
| Edition, Following, Leads | Shared `Screen` scroll view, including skeleton-to-loaded replacement |
| Person, Party, Electorate | Profile `Screen`s; votes, speeches, interests, party sources and records' own lists |
| Directories and declarations | Directory SectionList, division history SectionList, Just declared SectionList |
| Bills and records | Bills FlatList, bill detail/text reader FlatList, bill text contents FlatList, record lists and reader pages |
| Money | Public money, grants, largest grants, allocation, programs, agencies, donor/funding lists and record pages; Money map's scrollable panels |
| Reports and topics | Report reader, topic pages and their shared scroll containers |
| Explore and learn | Quiz, Time machine, year galleries, tide/words/matrix tools, chapters, glossary, photographic captions |
| Ask and Talk | Conversation, sources, answer tables, consent, report-answer and conversations; Talk transcript, sources, records and sign-in inside its own stack |
| Account and reference | Account/settings, sign-in/deletion, About, Coverage, Methods, sources/licences, datasets, portraits, photo credits and fonts; Licence's nested stack |
| Seat, welcome steps, filters, community | Seat chooser/state list, welcome minute/seat steps, Filters/facets and Community's native stack |
| Other native routes | Source destination and source/citation/rule/term sheet frames; fixed/short/loading states restore visible bars |

Direct-container audit (in addition to the shared `Screen` / `ClearBarRest`
routes):

| Container | Owners under the shared stack layouts |
| --- | --- |
| FlatList | `bills/BillsList`, `records/ReaderList`, `records/BillTextContents`, `people/RecordList`, `people/PersonLists`, `money-public/parts`, `sources/PortraitsList` |
| SectionList | `directories/DirectoryScreen`, `directories/DivisionHistory`, `declarations/Declarations`, `people/PersonLists`, `people/PartySources`, `vic-election/shared`, `explore/PhotoCredits` |
| Vertical ScrollView | `design/layout` (Screen and shared sheet lists), `navigation/SourceDestination`, `features/sheets/frame`, `ask/AskScreen`, `ask/SourcesPane`, `ask/AskConsent`, `ask/ReportSheet`, `talk/TalkScreen`, `talk/Consent`, `quick-search/WideSearch`, `money/MoneyScreen`, `money/map/MoneyMapPanel`, `explore/PhotoViewer` captions |

Deliberate exclusions:

- Screens that already set `headerShown: false`: the main Welcome page and
  `term-tip` retain their own close/content controls. The `money-node` alias
  only redirects to the covered Money record; it renders no scrolling page. Nested
  Account, Talk, Seat, Licence, Conversations and Filters *shells* have no
  header of their own; their leaf stacks are covered above.
- Photo pinch/zoom and horizontal paging, year-gallery horizontal scrolling,
  Today people cards, Ask dock starters and answer tables, search scope chips
  and other horizontal selectors.
  Horizontal travel is not a reading direction; photo chrome retains its
  explicit tap-to-toggle behavior. Vertical photo captions are covered while
  that native chrome is enabled.
- Portal menus and AndroidSheet/AndroidPhoto/PhotoViewer.android are not iOS
  routes with native navigation. The main Money map has no vertical scrolling;
  its bars stay visible until a scrollable panel is used.
- A layout-level route error replaces its navigator with the short recovery
  ScrollView (`design/route-error`); unmounting releases the native observer
  and restores bars. Recovery controls stay available rather than hiding.
- `test-screens/VoiceBridgeTestScreen` has no native header in its development
  root route and is excluded from production bundles; it is a voice test panel.

## Native build and phone checks

Desktop Jest, TypeScript, lint and mobile-static cannot establish UIKit pixel
layout. The unsigned Release GitHub Actions build checks the Swift/Objective-C++
integration on Xcode 27.2. Check the resulting app on a regular iPhone and on the
Duo's outer and inner displays:

1. Today, Bills and Search: down 10 pt, up 10 pt, tiny direction changes,
   momentum, top rubber-banding, bottom rubber-banding, pull-to-refresh,
   status-bar scroll-to-top and selected-tab reselect. Both groups must fade
   together, their old locations must pass touches through, and hidden chrome
   must leave no top/bottom/side reservation or page-ground fade behind it.
2. Open a person and party from a scrolled list; test profile, votes, speeches,
   interests, directory sticky sections, Just declared, largest grants, report
   reader and bill text/contents. Check slow data/skeleton replacement, first
   and final rows with visible bars, and no jump or hide/reveal oscillation when
   insets change. Test Back, interactive back/cancel and tab switches mid-fade.
3. Ask: scroll a long conversation and its sources pane, focus “Ask about the
   record”, open/dismiss the software keyboard, dismiss it while keeping text
   focus, then leave Ask. The composer stays visible and bars remain visible
   while editing. Test Search's native field and Account email/code fields too.
4. Account → Methods/Portraits/Photo credits, Filters/facets, Seat chooser and
   Talk → sources/record: scroll, change sheet detents and dismiss. Short and
   fixed screens must show bars. Photo: pinch/pan, page sideways, scroll a long
   caption and tap chrome off/on without resetting the image.
5. Turn VoiceOver and Switch Control on while bars are hidden. Connect a
   hardware keyboard, enable Full Keyboard Access and navigate with Tab. Each
   restores/pins bars. Repeat with Reduce Motion (quick crossfade), Reduce
   Transparency and Increase Contrast (the solid backing must fade too).
6. Fold/unfold and rotate while scrolled/hidden and during a fade. Both Duo
   capsules must animate, not merely the title band, and the safe area must
   follow the new edge. Check iPad sidebar/top-tab behavior as well.

The native compile and pure Linux tests do not replace these device checks.
No release submission or version change is part of this change.
