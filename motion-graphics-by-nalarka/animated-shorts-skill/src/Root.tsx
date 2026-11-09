import React from "react";
import { Composition } from "remotion";
// The episode being built (ep2: the dazzle ships, narrated by Bang Story's Gemini voice). ep1 stays as the example.
import { Episode, ShotStill, totalFrames } from "./ep2/Episode";
import { LongEpisode, longFrames } from "./ep1/Long";

export const Root: React.FC = () => (
  <>
    <Composition id="Short" component={Episode} width={1080} height={1920} fps={30} durationInFrames={totalFrames(30)} defaultProps={{ captions: true, music: true }} />
    <Composition id="Long" component={LongEpisode} width={1920} height={1080} fps={30} durationInFrames={longFrames(30)} />
    <Composition id="Short16x9" component={Episode} width={1920} height={1080} fps={30} durationInFrames={totalFrames(30)} defaultProps={{ captions: false, music: true }} />
    <Composition id="Shot" component={ShotStill} width={1080} height={1920} fps={30} durationInFrames={300} defaultProps={{ id: 1 }} />
  </>
);
