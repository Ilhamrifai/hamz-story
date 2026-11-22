# OpenMotion reconstruction helpers

`reconstruction.js` is copied unchanged from
[`nexu-io/openmotion`, commit `9060f47d0da079c26bb7f0dc0e27a402d81cf4f4`](https://github.com/nexu-io/openmotion/blob/9060f47d0da079c26bb7f0dc0e27a402d81cf4f4/skills/openmotion-recreate/assets/reconstruction.js).
It provides seekable Canvas texture and particle helpers. The upstream Apache-2.0 license is retained in
`resources/licenses/openmotion-LICENSE.txt` and shipped with the application.

Bang Story's project adapter, planner, sandbox, timeline integration and frame encoder are local implementations.
The full upstream Studio, Hyperframes runtime, installation scripts and provider/key storage are not bundled.
The planner adapts OpenMotion's observation → motion guide → editable source method to Bang Story's own LLM,
reference evidence, narration and export pipeline. No third-party reference films, logos, fonts or character assets
are copied into this integration.

Three.js follows the existing application's Three.js dependency. GSAP 3.15.1 is included locally under its
standard license; see `resources/licenses/gsap-NOTICE.txt`. Authored animation is code-driven and seekable;
this adapter does not implement a visual GSAP animation builder.
