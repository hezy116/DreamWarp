import React from "react";
import { Composition } from "remotion";
import { Demo } from "./Demo";
import { FPS, HEIGHT, WIDTH, totalFrames } from "./timeline";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="DreamWarpDemo"
      component={Demo}
      durationInFrames={totalFrames()}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
    />
  );
};
