# Groups D&E Combined Task 2: Hierarchical State Machine Navigation and Display

Collapsing, expanding, hiding, fading, and navigating hierarchical state-machine diagrams

Starting-point code link:
Dynamic State Machine:
https://github.com/ATOMIC-138/AI-Dynamic-State-Machine-Diagrams---GROUP-M.git

## 1. Objective

Extend the existing browser-based State Machine Diagram (SMD) editor to support interactive navigation through hierarchical state machines.

Our system uses process algebra to describe system behavior. That process algebra may contain nested regions representing hierarchical states or submachines.

The existing software can generate a state-machine diagram from process algebra and determine an initial placement of its nodes and transitions.

Your assignment is to make those existing hierarchies easy to explore.

The user should be able to:

1. Collapse an expanded submachine into a normal-sized state node.
2. Expand a collapsed submachine to reveal its internal states.
3. Fade the contents of a submachine while retaining its original size.
4. Hide the contents of a submachine while retaining its original size.
5. Open a submachine in a separate browser window.
6. Pan smoothly around a large diagram.
7. Zoom in and out continuously.
8. Display nested submachines recursively, including very small internal diagrams that become readable when zoomed into.
9. Control how many hierarchical levels are shown.
10. Preserve the relationship between the visible diagrams and their underlying hierarchical state-machine definitions.

Your responsibility is visualization and navigation, not changing the hierarchy itself.

You should not assume that you have read any assignments given to other engineering groups.

## 2. Background: Hierarchical state machines

A state-machine diagram consists of states connected by transitions.

Our system represents the corresponding behavior using process algebra. The process algebra may define submachines containing their own states and transitions.

For example, a top-level state machine might contain:

```text
S1 ---> [ProcessOrder] ---> S2
```

Here ProcessOrder is not necessarily an ordinary bottom-level state. It may represent an entire subordinate state machine.

Internally, it might contain:

```text
Validate ---> Calculate ---> Charge ---> Complete
```

The state machine is therefore hierarchical.

A subordinate state machine may itself contain further subordinate state machines, producing several levels of nesting.

Two ways of displaying the hierarchy

Our editor should support two complementary ways of viewing this structure.

Expanded hierarchy: The subordinate states appear inside a dotted enclosure, at a scale suitable for viewing their individual nodes.

Recursive hierarchy: The subordinate state machine is displayed inside the graphical area of its enclosing state. Its contents may initially be very small, but become readable when the user zooms in.

These are different ways of displaying the same underlying hierarchy.

The user should be able to navigate between them without changing the process algebra or the meaning of the state machine.

## 3. Recognizing hierarchical states

The software must distinguish ordinary states from states representing submachines.

The underlying model should identify:

| Information | Purpose |
| --- | --- |
| State ID | Unique identity of the state |
| State name | Displayed name, when available |
| Submachine ID | Identifies the associated submachine, if any |
| Parent hierarchy | The containing submachine |
| Internal states | States belonging to the submachine |
| Internal transitions | Transitions within that submachine |
| Boundary transitions | Connections entering or leaving the submachine |
| Display geometry | Saved positions and dimensions |
| Display mode | Expanded, collapsed, faded, or hidden |

This assignment does not require creating or modifying these relationships.

The existing model or another development group supplies them.

Your group is responsible for displaying the hierarchy correctly and allowing the user to navigate it.

## 4. Collapsing a submachine

When a submachine is expanded, its internal states are enclosed by a dotted boundary.

For example:

```text
          ................................
          .                              .
S1 ------>. S3 ---> S4 ---> S5          .------> S2
          .                              .
          ................................
```

When the user right-clicks the dotted boundary, display a context menu containing:

Collapse Submachine

Selecting this option replaces the expanded enclosure with a single, normal-sized state node.

For example:

```text
S1 ------> (( ProcessOrder )) ------> S2
```

The double parentheses here illustrate the thicker outline; they are not literal text to display.

Appearance of the collapsed node

A collapsed submachine should:

- Have approximately the same size as an ordinary state node.
- Display the submachine's name when available.
- Have a noticeably thicker outline than an ordinary state.
- Remain selectable and draggable using the editor's existing controls.
- Indicate visually that it can be expanded.

The thicker outline is an editor convention indicating that the node contains a subordinate state machine.

What happens to the transitions?

All transitions that previously entered the expanded submachine must now terminate at the collapsed node.

All transitions that previously exited the submachine must now originate from that node.

For example, suppose three different external states have transitions entering different internal states.

When collapsed, all three transitions point to the same collapsed submachine node.

However, the original internal destinations are remembered.

Likewise, outgoing transitions retain their original internal source information.

Collapsing changes the drawing, not the underlying graph or its behavior.

Preserve the original geometry

When a submachine collapses, the expanded enclosure becomes a small node.

This may leave a large amount of unused white space.

That is acceptable.

Do not automatically move neighboring states to fill that space.

The original expanded layout must be retained so that it can be restored later.

## 5. Expanding a collapsed submachine

When the user right-clicks a thick-bordered state node, provide:

Expand Submachine

The program restores the expanded hierarchical representation.

The internal states and transitions become visible again, and the original boundary connections return to their appropriate internal endpoints.

Requirements

- Restore the saved positions of internal states.
- Restore the saved internal transitions.
- Restore the original submachine enclosure.
- Restore the original boundary transition connections.
- Do not regenerate the layout unnecessarily.
- Do not automatically rearrange surrounding states.

Available space

For this assignment, assume the neighboring states have been positioned far enough apart that expanding the submachine will not create confusing overlaps.

Your group is not responsible for moving neighboring nodes to make room.

Test on diagrams with sufficient spacing.

The expansion may look unattractive in a tightly packed diagram. That is a layout problem, not a failure of this assignment.

## 6. Fading a submachine

The user may want to reduce the visual prominence of a submachine without changing its size or removing its internal content.

When the user right-clicks an expanded submachine boundary, provide:

Fade Submachine

This produces the following effect:

- The submachine retains its original dimensions.
- Its internal states remain visible.
- Its internal transitions remain visible.
- The internal content is shown in a faded, low-contrast color.
- The original dotted boundary becomes a normal, solid boundary.

For example:

```text
        ┌──────────────────────────────┐
        │                              │
        │  S3 ---> S4 ---> S5          │   (faded)
        │                              │
        └──────────────────────────────┘
```

The goal is to communicate that this region exists but is not currently the focus of attention.

Important distinction

Fading is not collapsing.

The submachine remains the same size, and its internal geometry remains in place.

Fading is also not deleting or disabling its behavior.

It is strictly a visualization operation.

Restoring the normal display

When a faded submachine is right-clicked, provide:

Show Submachine Normally

This restores the dotted boundary and the normal appearance of its internal states and transitions.

## 7. Hiding a submachine's contents

The user may instead want the submachine to occupy its original space but show none of its internal details.

Provide:

Hide Submachine Contents

The result is similar to fading, except that the internal states and transitions are completely invisible.

The boundary remains at its original size and becomes a normal solid line.

For example:

```text
        ┌──────────────────────────────┐
        │                              │
        │                              │
        │                              │
        └──────────────────────────────┘
```

This is different from collapsing.

| Operation | Size | Internal content |
| --- | --- | --- |
| Expanded normally | Original expanded size | Fully visible |
| Faded | Original expanded size | Visible but faded |
| Hidden | Original expanded size | Not visible |
| Collapsed | Normal state-node size | Not visible |

External connections

Incoming and outgoing transitions must remain visible.

When internal endpoints are hidden, the external connections should terminate or originate at the visible boundary, while retaining their original endpoint information.

Do not delete any transition.

Restoring hidden content

Right-clicking the boundary should provide:

Show Submachine Normally

The internal states and transitions return immediately to their original positions.

## 8. Submachine context menus

For an expanded submachine, right-clicking its dotted boundary should offer:

```text
Submachine Display
    Collapse Submachine
    Fade Submachine
    Hide Submachine Contents
    Open in New Window
```

For a faded or hidden submachine, provide:

```text
Submachine Display
    Show Submachine Normally
    Collapse Submachine
    Open in New Window
```

For a collapsed, thick-bordered node:

```text
Submachine Display
    Expand Submachine
    Expand Compactly
    Open in New Window
```

These commands must integrate into the editor's existing context-menu system.

Other engineering groups may add commands for changing the hierarchy, renaming submachines, or editing the underlying process algebra.

Do not overwrite those commands.

Boundary hit testing

A user should not have to click exactly on a dotted line.

Allow approximately a couple of pixels of tolerance on either side of the boundary.

However, when two nested boundaries are close together, the editor must distinguish them.

Use the nearest eligible boundary to determine which submachine the user clicked.

This should work even when the boundary is dotted rather than solid.

## 9. Recursive display of submachines

This is one of the central features of the assignment.

A hierarchical state machine can contain another state machine, which can itself contain another.

The existing software already has an initial-placement mechanism for individual state-machine diagrams.

Your assignment is to apply that existing placement mechanism recursively to hierarchical state machines.

Example

Suppose the top-level state machine contains:

```text
[A] ---> [ProcessOrder] ---> [B]
```

Internally, ProcessOrder contains:

```text
[Validate] ---> [Payment] ---> [Complete]
```

And Payment contains:

```text
[Authorize] ---> [Transfer]
```

The complete hierarchy is:

```text
Top Level
    A
    ProcessOrder
        Validate
        Payment
            Authorize
            Transfer
        Complete
    B
```

The user should be able to see this hierarchy at different scales.

Recursive positioning

The top-level diagram uses ordinary-sized nodes.

Within a hierarchical state, the subordinate state machine uses its own placement.

If the subordinate machine contains further hierarchy, the procedure repeats.

Each level is positioned relative to its containing state.

The layout of each level is therefore local to that submachine.

For example, a process might have:

```text
ProcessOrder
    Local layout:
        Validate   (x1,y1)
        Payment    (x2,y2)
        Complete   (x3,y3)
```

These coordinates describe the arrangement within ProcessOrder, rather than coordinates in the complete top-level diagram.

A recursive transformation converts those local coordinates into the positions actually displayed on the screen.

Reuse the existing layout code

Do not develop a new state-placement algorithm from scratch.

Use the existing algorithm at each level.

Your job is to organize the hierarchical placement and display transformations.

Once a local layout has been generated or manually adjusted, retain it rather than regenerating it on every zoom or display change.

## 10. Compact expansion

A collapsed submachine normally appears as a single state-sized node.

We also want a way to display its internal diagram within a relatively small area, rather than expanding the surrounding layout to the full size of its internal contents.

Provide the option:

Expand Compactly

In this mode, the internal states and transitions are drawn inside the area allocated to the hierarchical state, at a reduced scale.

For example:

```text
A ---> [ ProcessOrder                 ] ---> B
       [  Validate -> Payment -> Done  ]
```

The internal states may be extremely small.

At the current zoom level, their labels may be unreadable, or several lines may visually merge together.

That is acceptable.

The purpose is to allow users to zoom into the submachine when they want to inspect its contents.

This is the crucial distinction between ordinary expansion and compact expansion:

- Expand Submachine: Restore the saved full-size expanded enclosure.
- Expand Compactly: Show the internal hierarchy in a scaled-down form within the containing state.

The compact view should preserve the proportions and local arrangement of the internal graph.

Do not recompute the layout merely because it is being rendered at a different scale.

## 11. Continuous zooming

The user must be able to zoom smoothly in and out of the complete diagram.

The intended behavior is similar to navigating a large map.

At low magnification, the user sees the broad structure.

At higher magnification, the contents of smaller hierarchical states become readable.

Required controls

Support:

- Mouse wheel upward: Zoom in.
- Mouse wheel downward: Zoom out.
- Ctrl + Plus: Zoom in.
- Ctrl + Minus: Zoom out.

The zoom should affect the diagram viewport, not the browser's entire user interface.

If necessary, intercept these controls when the diagram has focus so that they operate on the diagram.

Do not interfere with ordinary text editing in other controls.

Zoom behavior

- Zoom continuously, rather than jumping between a few unrelated layouts.
- Preserve relative positions of all nodes and enclosures.
- Scale nested state-machine drawings consistently.
- Prefer zooming toward the mouse pointer's location.
- Avoid regenerating the state-machine layout during zoom.
- Keep the underlying graph unchanged.

The most important principle is that the user is changing their viewing scale, not changing the model.

Very small details

When the user zooms out, internal states may become too small to read.

Do not enlarge those individual states artificially.

Their small size correctly reflects their position within the larger hierarchy.

The user can zoom in to inspect them.

At extremely small sizes, text or internal details may be suppressed for rendering efficiency, provided they return when the user zooms in.

## 12. Panning around the diagram

The user must be able to move around a large state-machine diagram using the mouse.

Required behavior

When the user left-clicks empty background space and drags:

- The entire diagram moves with the pointer.
- All states, transitions, labels, and hierarchical enclosures move together on the screen.
- Their relative positions remain unchanged.

This is panning, not editing.

For example, dragging the background to the right moves the displayed diagram to the right, revealing more of the area to the left.

Interaction with existing editing tools

The editor already allows individual nodes to be dragged.

Your navigation controls must not interfere with that behavior.

Therefore:

- Dragging empty background space pans the viewport.
- Dragging an ordinary state moves that state using the existing editor behavior.
- Dragging a transition label uses the existing label controls.
- Right-clicking a node or boundary opens the appropriate context menu.

The distinction between navigating the viewport and editing the graph must be reliable.

## 13. Controlling the visible hierarchy depth

The user should be able to control how many nested levels of hierarchy are displayed.

This is separate from zooming.

Zoom changes magnification.

Hierarchy depth controls which levels of internal detail are rendered.

For example:

```text
Top Level
    ProcessOrder
        Payment
            Authorize
```

At hierarchy depth 1, show the top-level states, with their submachines collapsed.

At depth 2, show one additional level inside those states.

At depth 3, show another level of nested submachines.

Hotkeys

Use:

| Key | Display behavior |
| --- | --- |
| 1 | Show one hierarchical level |
| 2 | Show two hierarchical levels |
| 3 | Show three hierarchical levels |

The same approach can be extended to additional depths later.

For this assignment, implementing 1, 2, and 3 is sufficient.

What happens when the depth changes?

The program recursively determines which submachines are displayed internally and which remain collapsed.

For example, switching from depth 1 to depth 3 reveals additional subordinate diagrams.

Switching back to depth 1 hides those internal levels behind their containing states.

This must not change the underlying process algebra or hierarchy.

Relationship to manual expansion

A user may individually collapse or expand a submachine using its context menu.

A hierarchy-depth command is a convenient way to set the visible depth across the current view.

The depth command may replace the current expansion choices, but it must not destroy saved internal geometry.

The user can subsequently use right-click commands to customize individual submachines.

Relationship to zoom

Changing hierarchy depth should not automatically zoom the viewport.

Changing zoom should not automatically change the selected hierarchy-depth setting.

These are independent navigation controls.

The combination is powerful:

- Depth controls how much hierarchy is displayed.
- Zoom controls how large that displayed hierarchy appears.
## 14. Opening a submachine in a separate window

Right-clicking an expanded submachine boundary or collapsed hierarchical state should also offer:

Open Submachine in New Window

This opens a separate browser window containing the selected submachine.

The window uses the same state-machine editor and navigation controls.

However, its main content is the selected submachine rather than the complete top-level machine.

Example

The original diagram might be:

```text
A ---> [ProcessOrder] ---> B
```

The new window displays:

```text
ProcessOrder

[Validate] ---> [Payment] ---> [Complete]
```

The user can inspect this diagram independently of the original window.

Preserve knowledge of external connections

Although the separate window focuses on the selected submachine, we must not lose information about how the submachine connects to the larger machine.

Suppose the original machine contains:

```text
A -----> ProcessOrder
B -----> ProcessOrder

ProcessOrder -----> C
```

In the separate window, the selected submachine should display its internal states, together with abstract representations of connections to the outside world.

For example:

```text
[From A] ----\
              \
               [Internal Entry] ---> ...
              /
[From B] ----/

        ... ---> [To C]
```

These outside nodes are navigation placeholders, not newly created state-machine states.

They represent the actual external sources and destinations known from the original model.

Peripheral information

The separate window must retain information about the external endpoints, including:

- The identity of the external source or destination.
- The original transition identity.
- The internal state to which the transition actually connects.
- The direction of the connection.
- The association with the containing state machine.

The user should have an option to show or hide this peripheral information.

For example:

```text
View
    Show External Connections    ✓
```

When peripheral information is hidden, the window shows only the internal submachine.

When enabled, it shows the abstract external connections.

The external connections must refer back to the original model. Do not create independent copies of those external states.

Important distinction

Opening a submachine in another window is not the same as zooming into it in the original diagram.

A separate window establishes a new viewing context.

It focuses on one submachine but retains the identities of its connections to the larger model.

The main window remains open.

## 15. Independent navigation in multiple windows

Each window should have its own viewport.

For example:

- The main window may show the whole system at low magnification.
- A second window may show ProcessOrder at high magnification.
- A third window may show a submachine inside ProcessOrder.

Each window should support independent zooming, panning, and hierarchy-depth controls.

All windows refer to the same underlying state-machine definitions.

This assignment does not require sophisticated live synchronization or concurrent-edit conflict resolution.

The essential requirement is that opening a window does not duplicate the behavioral model.

Display settings and navigation state may differ between windows.

## 16. Saving display and navigation state

The system should preserve the user's display choices when appropriate.

For each submachine, the editor should be able to remember:

- Whether it is collapsed or expanded.
- Whether it is faded or hidden.
- Whether compact expansion is selected.
- Its previously saved expanded geometry.
- Its local internal layout.
- Its parent-child hierarchy.

For each viewport or window, the editor should maintain:

- Current zoom level.
- Current pan position.
- Current hierarchy-depth setting.
- The submachine being viewed.
- Whether peripheral connections are visible.

Use stable identifiers for states and submachines.

Do not identify a submachine merely by its current screen coordinates.

Avoid changing the model

These settings belong to the diagram's visual presentation.

They must not modify the process algebra or execution semantics.

For example, hiding a state machine's contents does not remove its internal interactions.

Similarly, collapsing a submachine does not convert its behavior into an atomic transition.

## 17. Graphical layout is outside scope

Your task is navigation and hierarchical display, not layout beautification.

The existing software already handles initial placement of states.

Your group should reuse that capability recursively where needed, but should not invent a replacement placement algorithm.

You are not responsible for:

- Repositioning nearby states when a submachine expands.
- Filling the white space left when a submachine collapses.
- Minimizing transition crossings after expansion.
- Reoptimizing the whole diagram when hierarchy depth changes.
- Automatically making room for a newly expanded submachine.
- Improving the shape of a dotted enclosure.
- Preventing every possible overlap in densely packed diagrams.
- Moving external nodes to accommodate compact hierarchical drawings.

For this assignment, assume test diagrams have been arranged with sufficient spacing.

If an expanded enclosure overlaps another node in a densely packed diagram, that is acceptable for now.

Do not sacrifice correct navigation or hierarchy preservation in an attempt to implement automatic beautification.

## 18. Other work excluded from this assignment

Your group is not responsible for:

- Creating new submachines.
- Deleting submachines.
- Modifying which states belong to a submachine.
- Converting states into transition edges.
- Editing guarded interactions.
- Editing transition labels or their formatting.
- Writing the process-algebra parser.
- Implementing consistency checking.
- Translating arbitrary graphical state machines into process algebra.
- Implementing the complete state-machine layout algorithm.
- Changing the semantics of internal, local, or external transitions.
- Developing a new state-machine renderer from scratch.

Use the existing editor, state-machine representation, and layout facilities.

Your work should integrate with other groups' contributions.

## 19. Acceptance tests

Demonstrate the following operations.

| Test | Expected result |
| --- | --- |
| Right-click expanded boundary | Submachine display menu appears |
| Click near dotted boundary | Correct boundary is selected with small hit tolerance |
| Collapse submachine | Enclosure becomes normal-sized, thick-bordered state |
| Collapse with multiple incoming edges | All external incoming edges connect to collapsed state |
| Collapse with multiple outgoing edges | All external outgoing edges remain represented |
| Expand collapsed state | Original internal states and geometry return |
| Expand after moving the viewport | Geometry and connections remain correct |
| Fade expanded submachine | Internal states become low contrast; boundary becomes solid |
| Hide submachine contents | Internal states disappear; boundary retains its size |
| Restore normal display | Original dotted enclosure and internal contents return |
| Compare hiding and collapsing | Hiding retains size; collapsing reduces size |
| Expand compactly | Internal diagram appears scaled down inside containing state |
| Zoom into compact submachine | Internal states become readable without regenerating layout |
| Zoom out | Entire hierarchy scales down consistently |
| Mouse wheel | Smooth zoom in/out |
| Ctrl+Plus / Ctrl+Minus | Diagram zoom changes |
| Drag white background | Viewport pans |
| Drag individual state | Existing state-dragging behavior remains functional |
| Press 1 | Top-level hierarchy displayed |
| Press 2 | One additional level displayed |
| Press 3 | Two additional levels displayed |
| Change depth and zoom | Controls operate independently |
| Open submachine in new window | Selected submachine appears independently |
| Show external connections | Abstract outside nodes identify the real external endpoints |
| Hide external connections | Peripheral nodes disappear without changing behavior |
| Open nested submachine | Additional navigation window works |
| Close secondary window | Main window remains unaffected |
| Save and reopen | Persistent display choices and layouts are restored |

Test with at least one state machine containing three levels of hierarchy.

Also include a submachine with multiple incoming and outgoing transitions, so that collapsing and opening the submachine can be tested properly.

## 20. Deliverables

At the end of the week, provide:

1. A working browser implementation integrated with the existing state-machine editor.
2. Collapse and expand functionality for hierarchical states.
3. Faded and hidden display modes.
4. Compact recursive expansion.
5. Recursive rendering of nested state-machine layouts.
6. Smooth mouse-based panning and zooming.
7. Keyboard zoom controls.
8. Hierarchy-depth controls using keys 1, 2, and 3.
9. The ability to open a submachine in a separate browser window.
10. Optional display of abstract external connections in that window.
11. Persistence of the hierarchy's display state and local geometry.
12. A demonstration of the acceptance tests and a brief description of any remaining limitations.

The implementation should be modular, allowing it to coexist with other groups' work on transition labels, hierarchy editing, and process-algebra conversion.

## 21. Final design principle

The purpose of this assignment is to let the user navigate a large hierarchical state machine without repeatedly rearranging or regenerating the diagram.

There are two complementary ideas.

First, selective visibility: A submachine can be expanded, collapsed, faded, or hidden. Each operation changes how much of the existing diagram is visible, without changing its behavior.

Second, recursive navigation: A state machine may be drawn inside another state machine, at progressively smaller scales. By zooming in, the user can inspect deeper levels. By zooming out, the user can recover the overall organization.

The hierarchy-depth controls provide another way to decide how much detail is displayed.

Opening a submachine in a separate window gives the user an independent view of that region, while retaining optional knowledge of its connections to the surrounding system.

The essential objective is to make a complex hierarchical state machine navigable at many levels of detail, while keeping every internal state, transition, and process-algebra definition intact.

Do not change the hierarchy, do not change the behavior, and do not spend this week implementing automatic layout beautification.

Concentrate on correct hierarchical display, predictable collapse/expand behavior, smooth navigation, and preservation of the existing model.
