import { MODULE_ID } from './constants.js';
import { pathsMatch, getCurrentBackgroundSrc } from './helpers.js';

const preloadedImages = new Map();
let lastBackgroundSrc = "";
let globalTransitionOldSrc = null;
let globalTransitionNewSrc = null;
let activeOverlay = null;

export function preloadModuleImages(paths) {
  if (!paths || !Array.isArray(paths)) return;
  paths.forEach(path => {
    if (!path || preloadedImages.has(path)) return;
    const img = new Image();
    img.src = path;
    preloadedImages.set(path, img);
  });
}

export function cleanupUnusedImages(currentPaths) {
  if (!currentPaths || !Array.isArray(currentPaths)) return;
  const pathSet = new Set(currentPaths);
  for (const [path, img] of preloadedImages) {
    if (!pathSet.has(path)) {
      preloadedImages.delete(path);
    }
  }
}

export function handleBackgroundTransition() {
  if (!canvas.ready || !canvas.primary?.background) return;

  const newSrc = getCurrentBackgroundSrc();
  if (!newSrc || pathsMatch(newSrc, lastBackgroundSrc)) return;

  const oldSrc = lastBackgroundSrc;
  lastBackgroundSrc = newSrc;

  if (!oldSrc) return;

  globalTransitionOldSrc = oldSrc;
  globalTransitionNewSrc = newSrc;

  setTimeout(() => {
    executeCanvasFade(oldSrc, newSrc);
  }, 50);
}

export function executeCanvasFade(oldSrc, newSrc) {
  if (!canvas.ready || !canvas.primary?.background) return;

  const bgMesh = canvas.primary.background;

  if (activeOverlay) {
    try {
      if (activeOverlay.parent) activeOverlay.parent.removeChild(activeOverlay);
      if (!activeOverlay.destroyed) activeOverlay.destroy();
    } catch (err) {}
    activeOverlay = null;
  }

  let oldTexture = null;
  try {
    const cachedImg = preloadedImages.get(oldSrc);
    if (cachedImg && cachedImg.complete) {
      oldTexture = PIXI.Texture.from(cachedImg);
    } else {
      oldTexture = PIXI.Texture.from(oldSrc);
    }
  } catch (err) {
    globalTransitionOldSrc = null;
    globalTransitionNewSrc = null;
    return;
  }

  if (!oldTexture) {
    globalTransitionOldSrc = null;
    globalTransitionNewSrc = null;
    return;
  }

  const overlay = new PIXI.Sprite(oldTexture);
  overlay.eventMode = "none";
  
  overlay.position.copyFrom(bgMesh.position);
  overlay.anchor.copyFrom(bgMesh.anchor || { x: 0, y: 0 });
  overlay.width = Math.abs(bgMesh.width);
  overlay.height = Math.abs(bgMesh.height);
  overlay.scale.x *= Math.sign(bgMesh.scale.x);
  overlay.scale.y *= Math.sign(bgMesh.scale.y);
  overlay.elevation = bgMesh.elevation ?? -Infinity;
  overlay.sort = bgMesh.sort + 1;
  overlay.alpha = 1;

  canvas.primary.addChild(overlay);
  if (typeof canvas.primary.sortChildren === "function") {
    canvas.primary.sortChildren();
  }

  activeOverlay = overlay;

  const duration = game.settings.get(MODULE_ID, 'transitionDuration') ?? 500;
  let startTimestamp = null;

  function fadeLoop(timestamp) {
    if (overlay.destroyed) return;

    if (!canvas.ready || !canvas.primary?.background || overlay !== activeOverlay) {
      try {
        if (overlay.parent) overlay.parent.removeChild(overlay);
        if (!overlay.destroyed) overlay.destroy();
      } catch (err) {}
      return;
    }

    if (!startTimestamp) startTimestamp = timestamp;
    const elapsed = timestamp - startTimestamp;
    const progress = Math.min(elapsed / duration, 1);

    overlay.alpha = 1 - progress;

    const targetElevation = bgMesh.elevation ?? -Infinity;
    if (overlay.sort !== bgMesh.sort + 1 || overlay.elevation !== targetElevation) {
      overlay.sort = bgMesh.sort + 1;
      overlay.elevation = targetElevation;
      if (typeof canvas.primary.sortChildren === "function") {
        canvas.primary.sortChildren();
      }
    }

    if (progress < 1) {
      requestAnimationFrame(fadeLoop);
    } else {
      try {
        if (overlay.parent) overlay.parent.removeChild(overlay);
        if (!overlay.destroyed) overlay.destroy();
      } catch (err) {}
      if (activeOverlay === overlay) activeOverlay = null;
    }
  }

  requestAnimationFrame(fadeLoop);
}

export function runCanvasReadyTransition() {
  const currentSrc = getCurrentBackgroundSrc();
  
  if (globalTransitionOldSrc && pathsMatch(globalTransitionNewSrc, currentSrc)) {
    executeCanvasFade(globalTransitionOldSrc, currentSrc);
    globalTransitionOldSrc = null;
    globalTransitionNewSrc = null;
  }
  
  lastBackgroundSrc = currentSrc;
  
  if (canvas.scene) {
    const sceneImages = canvas.scene.getFlag(MODULE_ID, 'imageList') || [];
    const tileImages = [];
    if (canvas.tiles?.placeables) {
      for (const tile of canvas.tiles.placeables) {
        const tImages = tile.document?.getFlag(MODULE_ID, 'imageList') || [];
        if (Array.isArray(tImages)) {
          tileImages.push(...tImages);
        }
      }
    }
    
    const allImages = [...new Set([...sceneImages, ...tileImages])];
    
    preloadModuleImages(allImages);
    cleanupUnusedImages(allImages);
  }
}

export async function animateTileTextureChange(tile, targetImagePath, duration) {
  if (!tile || !tile.mesh || !tile.document) {
    if (tile?.document) await tile.document.update({ "texture.src": targetImagePath });
    return;
  }

  if (tile.document.alpha === 0) {
    await tile.document.update({ "texture.src": targetImagePath });
    return;
  }

  const animDuration = duration ?? (game.settings.get(MODULE_ID, 'transitionDuration') ?? 500);
  const oldSrc = tile.document.texture.src;

  try {
    if (typeof foundry?.canvas?.loadTexture === "function") {
      await foundry.canvas.loadTexture(targetImagePath);
    } else if (PIXI.Assets && typeof PIXI.Assets.load === "function") {
      await PIXI.Assets.load(targetImagePath);
    } else {
      await PIXI.Texture.fromURL(targetImagePath);
    }
  } catch (preloadError) {
    await tile.document.update({ "texture.src": targetImagePath });
    return;
  }

  let oldTexture = null;
  try {
    const cachedImg = preloadedImages.get(oldSrc);
    if (cachedImg && cachedImg.complete) {
      oldTexture = PIXI.Texture.from(cachedImg);
    } else {
      oldTexture = PIXI.Texture.from(oldSrc);
    }
  } catch (err) {
    await tile.document.update({ "texture.src": targetImagePath });
    return;
  }

  const overlay = new PIXI.Sprite(oldTexture);
  overlay.eventMode = "none";
  overlay.position.set(0, 0);
  overlay.anchor.copyFrom(tile.mesh.anchor || { x: 0, y: 0 });
  overlay.width = tile.mesh.texture.width;
  overlay.height = tile.mesh.texture.height;
  overlay.alpha = 1;

  tile.mesh.addChild(overlay);

  const originalVisible = tile.mesh.visible;
  const originalRenderable = tile.mesh.renderable;

  Object.defineProperty(tile.mesh, 'visible', {
    get: () => true,
    set: () => {},
    configurable: true
  });
  Object.defineProperty(tile.mesh, 'renderable', {
    get: () => true,
    set: () => {},
    configurable: true
  });

  await tile.document.update(
    { "texture.src": targetImagePath },
    { tomTransition: { type: "texture", oldSrc: oldSrc, duration: animDuration } }
  );

  await new Promise((resolve) => {
    let start = null;
    function fadeLoop(timestamp) {
      if (overlay.destroyed || !tile.mesh || tile.destroyed) return resolve();
      if (!start) start = timestamp;
      
      const progress = Math.min((timestamp - start) / animDuration, 1);
      overlay.alpha = 1 - progress;

      if (tile.mesh.texture && tile.mesh.texture.width > 16) {
        overlay.width = tile.mesh.texture.width;
        overlay.height = tile.mesh.texture.height;
      } else {
        overlay.width = oldTexture.width;
        overlay.height = oldTexture.height;
      }

      if (progress < 1) {
        requestAnimationFrame(fadeLoop);
      } else {
        resolve();
      }
    }
    requestAnimationFrame(fadeLoop);
  });

  try {
    if (tile.mesh && !tile.destroyed) {
      tile.mesh.removeChild(overlay);
      delete tile.mesh.visible;
      delete tile.mesh.renderable;
      tile.mesh.visible = originalVisible;
      tile.mesh.renderable = originalRenderable;
      if (typeof tile.refresh === "function") tile.refresh();
    }
  } catch (e) {}

  if (!overlay.destroyed) overlay.destroy();
}

export async function animateTileVisibility(tile, duration) {
  if (!tile || !tile.mesh || !tile.document) return;

  const animDuration = duration ?? (game.settings.get(MODULE_ID, 'transitionDuration') ?? 500);
  const currentAlpha = tile.document.alpha ?? 1;
  const targetAlpha = currentAlpha === 0 ? 1 : 0;
  const startAlpha = currentAlpha;

  if (game.socket) {
    game.socket.emit(`module.${MODULE_ID}`, {
      action: "animateVisibility",
      tileId: tile.id,
      startAlpha: startAlpha,
      targetAlpha: targetAlpha,
      duration: animDuration
    });
  }

  let animatedAlpha = startAlpha;
  const originalGetTargetAlpha = tile._getTargetAlpha;
  
  tile._getTargetAlpha = function() {
    return animatedAlpha;
  };

  if (targetAlpha === 1) {
    animatedAlpha = 0;
    if (typeof tile.refresh === "function") tile.refresh();
    else tile.mesh.alpha = 0;
    await tile.document.update(
      { alpha: 1 }, 
      { tomSkipLog: true, tomTransition: { type: "visibility", startAlpha: startAlpha, targetAlpha: targetAlpha, duration: animDuration } }
    );
  }

  await new Promise((resolve) => {
    let start = null;
    function fadeVisibility(timestamp) {
      if (!tile.mesh || tile.destroyed) return resolve();
      if (!start) start = timestamp;
      const progress = Math.min((timestamp - start) / animDuration, 1);
      
      animatedAlpha = startAlpha + (targetAlpha - startAlpha) * progress;
      
      if (typeof tile.refresh === "function") tile.refresh();
      tile.mesh.alpha = animatedAlpha;

      if (progress < 1) requestAnimationFrame(fadeVisibility);
      else resolve();
    }
    requestAnimationFrame(fadeVisibility);
  });

  if (originalGetTargetAlpha) tile._getTargetAlpha = originalGetTargetAlpha;
  else delete tile._getTargetAlpha;

  if (targetAlpha === 0) {
    await tile.document.update(
      { alpha: 0 }, 
      { tomSkipLog: true, tomTransition: { type: "visibility", startAlpha: startAlpha, targetAlpha: targetAlpha, duration: animDuration } }
    );
  } else {
    if (typeof tile.refresh === "function") tile.refresh();
  }
}

export async function playTileTextureTransitionLocal(tile, oldSrc, duration) {
  if (!tile || !tile.mesh) return;

  if (tile.document?.alpha === 0) return;

  const animDuration = duration ?? 500;
  let oldTexture = null;

  try {
    const cachedImg = preloadedImages.get(oldSrc);
    if (cachedImg && cachedImg.complete) {
      oldTexture = PIXI.Texture.from(cachedImg);
    } else {
      oldTexture = PIXI.Texture.from(oldSrc);
    }
  } catch (err) {
    return;
  }

  const overlay = new PIXI.Sprite(oldTexture);
  overlay.eventMode = "none";
  overlay.position.set(0, 0);
  overlay.anchor.copyFrom(tile.mesh.anchor || { x: 0, y: 0 });
  overlay.width = tile.mesh.texture.width;
  overlay.height = tile.mesh.texture.height;
  overlay.alpha = 1;

  tile.mesh.addChild(overlay);

  const originalVisible = tile.mesh.visible;
  const originalRenderable = tile.mesh.renderable;

  Object.defineProperty(tile.mesh, 'visible', {
    get: () => true,
    set: () => {},
    configurable: true
  });
  Object.defineProperty(tile.mesh, 'renderable', {
    get: () => true,
    set: () => {},
    configurable: true
  });

  await new Promise((resolve) => {
    let start = null;
    function fadeLoop(timestamp) {
      if (overlay.destroyed || !tile.mesh || tile.destroyed) return resolve();
      if (!start) start = timestamp;
      
      const progress = Math.min((timestamp - start) / animDuration, 1);
      overlay.alpha = 1 - progress;

      if (tile.mesh.texture && tile.mesh.texture.width > 16) {
        overlay.width = tile.mesh.texture.width;
        overlay.height = tile.mesh.texture.height;
      } else {
        overlay.width = oldTexture.width;
        overlay.height = oldTexture.height;
      }

      if (progress < 1) requestAnimationFrame(fadeLoop);
      else resolve();
    }
    requestAnimationFrame(fadeLoop);
  });

  try {
    if (tile.mesh && !tile.destroyed) {
      tile.mesh.removeChild(overlay);
      delete tile.mesh.visible;
      delete tile.mesh.renderable;
      tile.mesh.visible = originalVisible;
      tile.mesh.renderable = originalRenderable;
      if (typeof tile.refresh === "function") tile.refresh();
    }
  } catch (e) {}

  if (!overlay.destroyed) overlay.destroy();
}

export async function playTileVisibilityTransitionLocal(tile, startAlpha, targetAlpha, duration) {
  if (!tile || !tile.mesh) return;

  if (tile._tomVisibilityInterval && targetAlpha === 1) return;

  const animDuration = duration ?? 500;
  let animatedAlpha = startAlpha;

  if (tile._tomVisibilityInterval) cancelAnimationFrame(tile._tomVisibilityInterval);

  const originalGetTargetAlpha = tile._originalGetTargetAlpha ?? tile._getTargetAlpha;
  tile._originalGetTargetAlpha = originalGetTargetAlpha;

  tile._getTargetAlpha = function() {
    return animatedAlpha;
  };

  tile._tomAnimatedAlpha = startAlpha;

  await new Promise((resolve) => {
    let start = null;
    function fadeVisibility(timestamp) {
      if (!tile.mesh || tile.destroyed) return resolve();
      if (!start) start = timestamp;
      const progress = Math.min((timestamp - start) / animDuration, 1);
      
      animatedAlpha = startAlpha + (targetAlpha - startAlpha) * progress;
      tile._tomAnimatedAlpha = animatedAlpha;
      
      if (typeof tile.refresh === "function") tile.refresh();
      tile.mesh.alpha = animatedAlpha;

      if (progress < 1) tile._tomVisibilityInterval = requestAnimationFrame(fadeVisibility);
      else resolve();
    }
    tile._tomVisibilityInterval = requestAnimationFrame(fadeVisibility);
  });

  delete tile._tomAnimatedAlpha;

  if (targetAlpha === 1) {
    if (tile._originalGetTargetAlpha) {
      tile._getTargetAlpha = tile._originalGetTargetAlpha;
      delete tile._originalGetTargetAlpha;
    } else {
      delete tile._getTargetAlpha;
    }
  }
  
  delete tile._tomVisibilityInterval;

  if (typeof tile.refresh === "function") tile.refresh();
}