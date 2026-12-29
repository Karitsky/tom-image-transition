import { MODULE_ID } from './constants.js';
import { ToMImageTransitionWindow } from './window.js';
import { 
  preloadModuleImages, 
  handleBackgroundTransition, 
  runCanvasReadyTransition,
  playTileTextureTransitionLocal,
  playTileVisibilityTransitionLocal
} from './animation.js';

let tomWindowInstance = null;
let lastSceneId = null;

Hooks.once('init', () => {
  game.settings.register(MODULE_ID, 'previewPosition', {
    name: "TOM.Settings.PreviewPosition.Name",
    hint: "TOM.Settings.PreviewPosition.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      "right-edge": "TOM.Settings.PreviewPosition.Choices.RightEdge",
      "follow-mouse": "TOM.Settings.PreviewPosition.Choices.FollowMouse"
    },
    default: "right-edge"
  });

  game.settings.register(MODULE_ID, 'previewSize', {
    name: "TOM.Settings.PreviewSize.Name",
    hint: "TOM.Settings.PreviewSize.Hint",
    scope: "world",
    config: true,
    type: Number,
    range: {
      min: 100,
      max: 500,
      step: 50
    },
    default: 300
  });

  game.settings.register(MODULE_ID, 'transitionDuration', {
    name: "TOM.Settings.TransitionDuration.Name",
    hint: "TOM.Settings.TransitionDuration.Hint",
    scope: "world",
    config: true,
    type: Number,
    range: {
      min: 100,
      max: 2000,
      step: 100
    },
    default: 500
  });
});

function registerSocketListener() {
  if (!game.socket) return;
  game.socket.off(`module.${MODULE_ID}`);
  game.socket.on(`module.${MODULE_ID}`, (data) => {
    if (game.user.isGM) return;
    if (!canvas.ready || !canvas.tiles) return;
    if (data.action === "animateVisibility") {
      const tile = canvas.tiles.get(data.tileId);
      if (tile) playTileVisibilityTransitionLocal(tile, data.startAlpha, data.targetAlpha, data.duration);
    }
  });
}

Hooks.once('ready', () => {
  registerSocketListener();
  if (!game.user?.isGM) {
    const keys = ['previewPosition', 'previewSize', 'transitionDuration'];
    keys.forEach(key => {
      const setting = game.settings.settings.get(`${MODULE_ID}.${key}`);
      if (setting) setting.config = false;
    });
  }
});

Hooks.on('getSceneControlButtons', (controls) => {
  if (!game.user?.isGM) return;

  controls["tom-image-transition"] = {
    name: "tom-image-transition",
    title: "TOM.ModuleTitle",   
    icon: "fas fa-panorama", 
    order: 250,                    
    tools: []                  
  };
});

Hooks.on('renderSceneControls', (sceneControls, html) => {
  const mainButton = html.querySelector('[data-control="tom-image-transition"]');
  if (mainButton && !mainButton.dataset.tomListenerBound) {
    mainButton.dataset.tomListenerBound = "true";
    mainButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!tomWindowInstance) tomWindowInstance = new ToMImageTransitionWindow();
      if (tomWindowInstance.rendered) tomWindowInstance.close();
      else tomWindowInstance.render({ force: true });
    }, true);
  }
});

Hooks.on('canvasReady', () => {
  runCanvasReadyTransition();
  
  if (tomWindowInstance?.rendered) {
    const currentSceneId = canvas.scene?.id;
    if (currentSceneId && currentSceneId === lastSceneId) {
      tomWindowInstance.refreshList();
    } else {
      tomWindowInstance.render();
    }
    lastSceneId = currentSceneId;
  } else {
    lastSceneId = canvas.scene?.id;
  }
});

Hooks.on('updateScene', (scene, changes) => {
  if (scene.id === canvas.scene?.id && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) {
    const images = scene.getFlag(MODULE_ID, 'imageList') || [];
    preloadModuleImages(images);
  }

  if (scene.id === canvas.scene?.id && (foundry.utils.hasProperty(changes, "background") || foundry.utils.hasProperty(changes, "levels"))) {
    handleBackgroundTransition();
  }

  if (tomWindowInstance?.rendered && scene.id === canvas.scene?.id) {
    if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) {
      tomWindowInstance.refreshList();
    }
  }
});

Hooks.on('updateLevel', (level, changes) => {
  if (level.parent?.id === canvas.scene?.id && foundry.utils.hasProperty(changes, "background")) {
    handleBackgroundTransition();
  }
});

Hooks.on("updateTile", (tileDocument, change, options, userId) => {
  if (options.tomTransition && userId !== game.user.id) {
    const tile = canvas.tiles.get(tileDocument.id);
    if (tile) {
      const { type, oldSrc, duration, startAlpha, targetAlpha } = options.tomTransition;
      if (type === "texture" && oldSrc) {
        playTileTextureTransitionLocal(tile, oldSrc, duration);
      } else if (type === "visibility") {
        if (targetAlpha === 1) {
          if (tile._tomVisibilityInterval) {
            if (tile.mesh) {
              tile.mesh.alpha = tile._tomAnimatedAlpha ?? 0;
            }
          } else {
            playTileVisibilityTransitionLocal(tile, startAlpha, targetAlpha, duration);
          }
        } else if (targetAlpha === 0) {
          if (tile._originalGetTargetAlpha) {
            tile._getTargetAlpha = tile._originalGetTargetAlpha;
            delete tile._originalGetTargetAlpha;
          } else {
            delete tile._getTargetAlpha;
          }
          if (typeof tile.refresh === "function") tile.refresh();
        }
      }
    }
  }

  const app = tomWindowInstance || foundry.applications.instances.get("tom-image-transition-window");
  if (app && app.rendered && tileDocument.parent?.id === canvas.scene?.id) {
    const isSelectedTile = app.selectedTileId === tileDocument.id;
    const hasModuleFlagChange = change.flags && change.flags[MODULE_ID];
    
    if (hasModuleFlagChange) {
      app.refreshList();
    } else if (isSelectedTile && change.alpha !== undefined) {
      app.render();
    }
  }
});

Hooks.on("deleteTile", (tileDocument, options, userId) => {
  const app = tomWindowInstance || foundry.applications.instances.get("tom-image-transition-window");
  if (app && app.rendered) {
    if (app.selectedTileId === tileDocument.id) {
      app.selectedTileId = null;
      app.render();
    } else if (app.currentTab === 'tiles') {
      app.render();
    }
  }
});

Hooks.on("createTile", (tileDocument, options, userId) => {
  const app = tomWindowInstance || foundry.applications.instances.get("tom-image-transition-window");
  if (app && app.rendered && app.currentTab === 'tiles') {
    app.render();
  }
});