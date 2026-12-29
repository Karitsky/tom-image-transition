import { MODULE_ID } from './constants.js';
import { prepareImageContextList, getCurrentBackgroundSrc } from './helpers.js';
import { 
  animateTileTextureChange, 
  animateTileVisibility
} from './animation.js';

export class ToMImageTransitionWindow extends foundry.applications.api.ApplicationV2 {
  constructor(options = {}) {
    super(options);
    this.currentTab = 'scenes';
    this.selectedTileId = null;
  }
  
  static DEFAULT_OPTIONS = {
    id: "tom-image-transition-window",
    classes: ["sheet"],
    window: {
      title: "TOM.ModuleTitle",
      icon: "fas fa-panorama",
      resizable: true,
      controls: []
    },
    position: {
      width: 500,
      height: 600
    }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const scene = canvas.scene;
    context.currentTab = this.currentTab;
    context.hasScene = !!scene;
    context.selectedTileId = this.selectedTileId;
    
    context.tiles = canvas.tiles.placeables.map(t => {
        const isFav = !!t.document.getFlag(MODULE_ID, 'isFavorite');
        return {
            id: t.id,
            name: `${t.document.name || 'Unnamed Tile'} (${t.id.substring(0, 5)})`,
            isFavorite: isFav,
            isHidden: t.document.alpha === 0
        };
    });

    context.favoriteTiles = context.tiles.filter(t => t.isFavorite);

    const currentBg = getCurrentBackgroundSrc();
    const rawImages = scene ? (scene.getFlag(MODULE_ID, 'imageList') || []) : [];
    context.sceneImages = prepareImageContextList(rawImages, currentBg);

    let tileImages = [];
    context.tileIsFavorite = false;
    if (this.selectedTileId) {
        const tile = canvas.tiles.get(this.selectedTileId);
        if (tile) {
            const rawTileImages = tile.document.getFlag(MODULE_ID, 'imageList') || [];
            const currentTileSrc = tile.document.texture.src;
            context.tileHidden = tile.document.alpha === 0;
            context.tileIsFavorite = !!tile.document.getFlag(MODULE_ID, 'isFavorite');
            tileImages = prepareImageContextList(rawTileImages, currentTileSrc);
        }
    }
    context.tileImages = tileImages;
    return context;
  }

  _getListContent(context) {
    const labelApply = game.i18n.localize("TOM.Buttons.Apply");
    const labelDelete = game.i18n.localize("TOM.Buttons.DeleteImage");
    const labelActiveBg = game.i18n.localize("TOM.Panels.ActiveBackground");
    const labelActiveTile = game.i18n.localize("TOM.Panels.ActiveTileTexture");
    
    const images = this.currentTab === 'scenes' ? context.sceneImages : context.tileImages;
    const labelActive = this.currentTab === 'scenes' ? labelActiveBg : labelActiveTile;

    return `
      <div class="tom-image-list">
        ${images.map((img, idx) => {
          return `
          <div class="tom-image-row">
            <button type="button" class="tom-activate-btn" data-index="${idx}">${labelApply}</button>
            <div class="tom-image-item ${img.isActive ? 'active' : ''}" data-index="${idx}" data-path="${img.path}" draggable="true">
              <span class="tom-image-name" title="${img.decodedPath}">${img.fileName}</span>
              ${img.isActive ? `<i class="fas fa-eye tom-active-eye" title="${labelActive}"></i>` : ''}
              <button type="button" class="tom-delete-btn" data-index="${idx}" title="${labelDelete}"><i class="fas fa-trash"></i></button>
            </div>
          </div>`;
        }).join('')}
      </div>`;
  }

  async refreshList() {
    if (!this.rendered) return;
    document.querySelectorAll('.tom-preview-container').forEach(el => el.remove());
    const context = await this._prepareContext({});
    const html = this.element;
    const tabSection = html.querySelector(`section.tab[data-tab="${this.currentTab}"]`);
    if (!tabSection) return;

    const listContainer = tabSection.querySelector('.tom-image-list');
    const listHtml = this._getListContent(context);
    const tabScrollTop = tabSection.scrollTop;
    const listScrollTop = listContainer ? listContainer.scrollTop : 0;

    if (listContainer) listContainer.outerHTML = listHtml;
    else tabSection.insertAdjacentHTML('beforeend', listHtml);
    
    tabSection.scrollTop = tabScrollTop;
    const newListContainer = tabSection.querySelector('.tom-image-list');
    if (newListContainer && listScrollTop) newListContainer.scrollTop = listScrollTop;
    
    this._bindFileManagementEvents(html);
    this._bindDragDropEvents(html);
  }

  async _renderHTML(context, options) {
    const labelScenes = game.i18n.localize("TOM.Tabs.Scenes");
    const labelTiles = game.i18n.localize("TOM.Tabs.Tiles");
    const labelAdd = game.i18n.localize("TOM.Buttons.AddImage");
    const labelAddFolder = game.i18n.localize("TOM.Buttons.AddFolder");

    const labelFav = context.tileIsFavorite 
        ? game.i18n.localize("TOM.Buttons.RemoveFavorite") 
        : game.i18n.localize("TOM.Buttons.AddFavorite");
    const labelVisibility = context.tileHidden 
        ? game.i18n.localize("TOM.Buttons.MakeVisible") 
        : game.i18n.localize("TOM.Buttons.MakeInvisible");

    let sceneContent = !context.hasScene ? `<p class="tom-empty-message">${game.i18n.localize("TOM.Panels.NoActiveScene")}</p>` : `
        <div class="tom-action-buttons">
            <button type="button" class="tom-add-btn"><i class="fas fa-plus"></i> ${labelAdd}</button>
            <button type="button" class="tom-add-folder-btn" title="${labelAddFolder}"><i class="fas fa-folder-open"></i></button>
        </div>
        ${this._getListContent(context)}
      `;

    let favoriteBadgesHtml = '';
    if (context.favoriteTiles && context.favoriteTiles.length > 0) {
        favoriteBadgesHtml = `
        <div class="tom-tile-badges-container" style="display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px;">
            ${context.favoriteTiles.map(t => `
                <button type="button" class="tom-tile-badge-btn ${context.selectedTileId === t.id ? 'active' : ''}" data-tile-id="${t.id}" title="${t.name}" style="padding: 3px 8px; font-size: 0.85rem; display: flex; align-items: center; gap: 4px; width: auto; line-height: normal;">
                    <i class="fas fa-star" style="font-size: 0.75rem;"></i>
                    <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 120px;">${t.name}</span>
                    ${t.isHidden ? '<i class="fas fa-eye-slash" style="font-size: 0.75rem; margin-left: 2px; opacity: 0.7;"></i>' : ''}
                </button>
            `).join('')}
        </div>`;
    }

    let tileContent = `
        ${favoriteBadgesHtml}
        <div class="tom-tile-selector-container" style="display:flex; gap:8px; margin-bottom:8px;">
            <select class="tom-tile-select" style="flex:1;">
                <option value="">Select a Tile...</option>
                ${context.tiles.map(t => `<option value="${t.id}" ${context.selectedTileId === t.id ? 'selected' : ''}>${t.name}</option>`).join('')}
            </select>
            <button type="button" class="tom-fav-btn ${context.tileIsFavorite ? 'active' : ''}" style="width:40px;" ${!context.selectedTileId ? 'disabled' : ''} title="${labelFav}"><i class="${context.tileIsFavorite ? 'fas' : 'far'} fa-star"></i></button>
            <button type="button" class="tom-hide-btn" style="width:40px;" ${!context.selectedTileId ? 'disabled' : ''} title="${labelVisibility}"><i class="fas ${context.tileHidden ? 'fa-eye-slash' : 'fa-eye'}"></i></button>
        </div>
        <div class="tom-action-buttons">
            <button type="button" class="tom-add-btn" ${!context.selectedTileId ? 'disabled' : ''}><i class="fas fa-plus"></i> ${labelAdd}</button>
            <button type="button" class="tom-add-folder-btn" ${!context.selectedTileId ? 'disabled' : ''} title="${labelAddFolder}"><i class="fas fa-folder-open"></i></button>
        </div>
        ${context.selectedTileId ? this._getListContent(context) : '<div class="tom-image-list"></div>'}
    `;

    return `
      <div class="tom-window-content-wrapper">
        <nav class="sheet-tabs tabs" aria-label="ToM Window Navigation">
          <a class="item ${context.currentTab === 'scenes' ? 'active' : ''}" data-tab="scenes"><i class="fas fa-map"></i> ${labelScenes}</a>
          <a class="item ${context.currentTab === 'tiles' ? 'active' : ''}" data-tab="tiles"><i class="fas fa-cubes"></i> ${labelTiles}</a>
        </nav>
        <div class="tom-tab-content">
          <section class="tab ${context.currentTab === 'scenes' ? 'active' : ''}" data-tab="scenes">${sceneContent}</section>
          <section class="tab ${context.currentTab === 'tiles' ? 'active' : ''}" data-tab="tiles">${tileContent}</section>
        </div>
      </div>`;
  }

  _replaceHTML(htmlString, containerElement, options) {
    const scrollPositions = {};
    containerElement.querySelectorAll('.tom-image-list').forEach(el => {
        const tab = el.closest('section.tab')?.getAttribute('data-tab');
        if (tab) scrollPositions[tab] = el.scrollTop;
    });
    containerElement.innerHTML = htmlString;
    containerElement.querySelectorAll('.tom-image-list').forEach(el => {
        const tab = el.closest('section.tab')?.getAttribute('data-tab');
        if (tab && scrollPositions[tab] !== undefined) el.scrollTop = scrollPositions[tab];
    });
  }

  async _onClose(options) {
    document.querySelectorAll('.tom-preview-container').forEach(el => el.remove());
    await super._onClose(options);
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const html = this.element;
    if (!html) return;
    document.querySelectorAll('.tom-preview-container').forEach(el => el.remove());
    this._bindTabEvents(html);
    this._bindFileManagementEvents(html);
    this._bindTileManagementEvents(html);
    this._bindDragDropEvents(html);
  }

  _bindTabEvents(html) {
    html.querySelectorAll('.sheet-tabs .item').forEach(item => {
      item.addEventListener('click', (event) => {
        event.preventDefault();
        this.currentTab = item.getAttribute('data-tab');
        this.render();
      });
    });
  }

  _bindFileManagementEvents(html) {
    html.querySelectorAll('.tom-add-btn').forEach(addBtn => {
        if (addBtn.dataset.listenerBound) return;
        addBtn.dataset.listenerBound = "true";
        addBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const fp = new foundry.applications.apps.FilePicker.implementation({
              type: "image",
              callback: async (path) => {
                  try {
                    if (this.currentTab === 'scenes') {
                        const scene = canvas.scene;
                        if (!scene) return;
                        const images = scene.getFlag(MODULE_ID, 'imageList') || [];
                        if (!images.includes(path)) {
                            images.push(path);
                            await scene.setFlag(MODULE_ID, 'imageList', images);
                        }
                    } else if (this.selectedTileId) {
                        const tile = canvas.tiles.get(this.selectedTileId);
                        if (!tile) return;
                        const images = tile.document.getFlag(MODULE_ID, 'imageList') || [];
                        if (!images.includes(path)) {
                            images.push(path);
                            await tile.document.setFlag(MODULE_ID, 'imageList', images);
                        }
                    }
                  } catch (error) {
                    ui.notifications.error("Failed to add image.");
                  }
              }
            });
            fp.browse();
        });
    });

    html.querySelectorAll('.tom-add-folder-btn').forEach(addFolderBtn => {
        if (addFolderBtn.dataset.listenerBound) return;
        addFolderBtn.dataset.listenerBound = "true";
        addFolderBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const fp = new foundry.applications.apps.FilePicker.implementation({
              type: "folder",
              callback: async (folderPath) => {
                  try {
                      const source = fp.activeSource || "data";
                       const result = await foundry.applications.apps.FilePicker.implementation.browse(source, folderPath);
                      
                      const extensions = ['webp', 'jpg', 'jpeg', 'png', 'gif'];
                      const imageFiles = result.files.filter(file => {
                          const ext = file.split('.').pop().toLowerCase();
                          return extensions.includes(ext);
                      });

                      if (imageFiles.length === 0) {
                          ui.notifications.warn(game.i18n.localize("TOM.Notifications.NoImagesInFolder"));
                          return;
                      }

                      let addedCount = 0;
                      if (this.currentTab === 'scenes') {
                          const scene = canvas.scene;
                          if (!scene) return;
                          const images = scene.getFlag(MODULE_ID, 'imageList') || [];
                          let changed = false;
                          for (const path of imageFiles) {
                              if (!images.includes(path)) {
                                  images.push(path);
                                  addedCount++;
                                  changed = true;
                              }
                          }
                          if (changed) {
                              await scene.setFlag(MODULE_ID, 'imageList', images);
                          }
                      } else if (this.selectedTileId) {
                          const tile = canvas.tiles.get(this.selectedTileId);
                          if (!tile) return;
                          const images = tile.document.getFlag(MODULE_ID, 'imageList') || [];
                          let changed = false;
                          for (const path of imageFiles) {
                              if (!images.includes(path)) {
                                  images.push(path);
                                  addedCount++;
                                  changed = true;
                              }
                          }
                          if (changed) {
                              await tile.document.setFlag(MODULE_ID, 'imageList', images);
                          }
                      }

                      if (addedCount > 0) {
                          ui.notifications.info(game.i18n.format("TOM.Notifications.ImagesImported", { count: addedCount }));
                      } else {
                          ui.notifications.info(game.i18n.localize("TOM.Notifications.NoNewImages"));
                      }
                  } catch (error) {
                      console.error("TOM | Failed to import folder:", error);
                      ui.notifications.error(game.i18n.localize("TOM.Notifications.FolderImportFailed"));
                  }
              }
            });
            fp.browse();
        });
    });

    html.querySelectorAll('.tom-activate-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        const idx = parseInt(btn.getAttribute('data-index'), 10);
        const item = btn.closest('.tom-image-row').querySelector('.tom-image-item');
        const listContainer = btn.closest('.tom-image-list');
        const labelActive = (this.currentTab === 'scenes') ? game.i18n.localize("TOM.Panels.ActiveBackground") : game.i18n.localize("TOM.Panels.ActiveTileTexture");

        listContainer.querySelectorAll('.tom-image-item').forEach(el => {
            el.classList.remove('active');
            const eye = el.querySelector('.tom-active-eye');
            if (eye) eye.remove();
        });
        
        item.classList.add('active');
        
        const eyeIcon = document.createElement('i');
        eyeIcon.className = "fas fa-eye tom-active-eye";
        eyeIcon.title = labelActive;

        const deleteBtn = item.querySelector('.tom-delete-btn');
        if (deleteBtn) {
            item.insertBefore(eyeIcon, deleteBtn);
        } else {
            item.appendChild(eyeIcon);
        }

        try {
          if (this.currentTab === 'scenes') {
              const scene = canvas.scene;
              if (!scene) return;
              const images = scene.getFlag(MODULE_ID, 'imageList') || [];
              if (idx >= 0 && idx < images.length) {
                  const targetImagePath = images[idx];
                  const activeLevel = scene.levels.find(l => l.active) || scene.levels.contents[0];
                  if (activeLevel) await scene.updateEmbeddedDocuments("Level", [{ _id: activeLevel.id, "background.src": targetImagePath }]);
                  else await scene.update({ "background.src": targetImagePath });
              }
          } else if (this.selectedTileId) {
               const tile = canvas.tiles.get(this.selectedTileId);
               if (!tile) return;
               const images = tile.document.getFlag(MODULE_ID, 'imageList') || [];
               if (idx >= 0 && idx < images.length) {
                  const targetImagePath = images[idx];
                  const duration = game.settings.get(MODULE_ID, 'transitionDuration') || 500;
                  await animateTileTextureChange(tile, targetImagePath, duration);
               }
          }
        } catch (error) {
          ui.notifications.error("Failed to apply image transition.");
        }
      });
    });

    html.querySelectorAll('.tom-delete-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        const idx = parseInt(btn.getAttribute('data-index'), 10);
        try {
          if (this.currentTab === 'scenes') {
              const scene = canvas.scene;
              if (!scene) return;
              const images = scene.getFlag(MODULE_ID, 'imageList') || [];
              if (idx >= 0 && idx < images.length) {
                images.splice(idx, 1);
                await scene.setFlag(MODULE_ID, 'imageList', images);
              }
          } else if (this.selectedTileId) {
              const tile = canvas.tiles.get(this.selectedTileId);
              const images = tile.document.getFlag(MODULE_ID, 'imageList') || [];
              if (idx >= 0 && idx < images.length) {
                images.splice(idx, 1);
                await tile.document.setFlag(MODULE_ID, 'imageList', images);
              }
          }
        } catch (error) {
          ui.notifications.error("Failed to delete image.");
        }
      });
    });
  }

  _bindTileManagementEvents(html) {
    const tileSelect = html.querySelector('.tom-tile-select');
    if (tileSelect) {
        tileSelect.addEventListener('change', (e) => {
            this.selectedTileId = e.target.value;
            this.render();
        });
    }

    html.querySelectorAll('.tom-tile-badge-btn').forEach(badgeBtn => {
        badgeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            this.selectedTileId = badgeBtn.getAttribute('data-tile-id');
            this.render();
        });
    });

    const favBtn = html.querySelector('.tom-fav-btn');
    if (favBtn) {
        favBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            const tile = canvas.tiles.get(this.selectedTileId);
            if (!tile) return;

            const icon = favBtn.querySelector('i');
            if (!icon) return;

            const currentlyFavorite = icon.classList.contains('fas');

            if (currentlyFavorite) {
                icon.className = 'far fa-star';
                favBtn.classList.remove('active');
            } else {
                icon.className = 'fas fa-star';
                favBtn.classList.add('active');
            }

            try {
                await tile.document.setFlag(MODULE_ID, 'isFavorite', !currentlyFavorite);
            } catch (error) {
                ui.notifications.error("Failed to toggle favorite state.");
            }
        });
    }

    const hideBtn = html.querySelector('.tom-hide-btn');
    if (hideBtn) {
        hideBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            try {
              const tile = canvas.tiles.get(this.selectedTileId);
              if (!tile) return;
              const duration = game.settings.get(MODULE_ID, 'transitionDuration') || 500;
              
              const currentAlpha = tile.document.alpha;
              const targetAlpha = currentAlpha === 0 ? 1 : 0;

              const icon = hideBtn.querySelector('i');
              if (icon) {
                icon.className = targetAlpha === 0 ? 'fas fa-eye-slash' : 'fas fa-eye';
              }

              await animateTileVisibility(tile, duration);
              
              await this.refreshList();
            } catch (error) {
              ui.notifications.error("Failed to toggle tile visibility.");
            }
        });
    }
  }

  _bindDragDropEvents(html) {
    let previewEl = null;
    html.querySelectorAll('.tom-image-item').forEach(item => {
      item.addEventListener('mouseenter', (e) => {
        const path = item.getAttribute('data-path');
        if (!path) return;
        document.querySelectorAll('.tom-preview-container').forEach(el => el.remove());
        const posMode = game.settings.get(MODULE_ID, 'previewPosition');
        const maxSize = game.settings.get(MODULE_ID, 'previewSize') || 300;
        previewEl = document.createElement('div');
        previewEl.className = 'tom-preview-container';
        const img = document.createElement('img');
        img.src = path;
        img.style.maxWidth = `${maxSize}px`;
        img.style.maxHeight = `${maxSize}px`;
        img.style.objectFit = 'contain';
        previewEl.appendChild(img);
        document.body.appendChild(previewEl);

        if (posMode === 'right-edge') {
          const winRect = this.element.getBoundingClientRect();
          const itemRect = item.getBoundingClientRect();
          previewEl.style.top = `${itemRect.top}px`;
          previewEl.style.left = `${winRect.right + 4}px`;
        } else {
          previewEl.style.top = `${e.clientY + 8}px`;
          previewEl.style.left = `${e.clientX + 8}px`;
        }
      });

      item.addEventListener('mousemove', (e) => {
        if (!previewEl) return;
        const posMode = game.settings.get(MODULE_ID, 'previewPosition');
        if (posMode === 'follow-mouse') {
          previewEl.style.top = `${e.clientY + 8}px`;
          previewEl.style.left = `${e.clientX + 8}px`;
        }
      });

      const clearPreview = () => {
        document.querySelectorAll('.tom-preview-container').forEach(el => el.remove());
        previewEl = null;
      };
      
      item.addEventListener('mouseleave', clearPreview);
      item.addEventListener('dragstart', (e) => { clearPreview(); item.classList.add('dragging'); e.dataTransfer.setData('text/plain', item.getAttribute('data-index')); });
      item.addEventListener('dragend', (e) => { item.classList.remove('dragging'); });
      item.addEventListener('dragover', (e) => { e.preventDefault(); item.classList.add('drag-over'); });
      item.addEventListener('dragleave', (e) => { item.classList.remove('drag-over'); });
      item.addEventListener('drop', async (e) => {
        e.preventDefault();
        item.classList.remove('drag-over');
        const fromIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
        const toIdx = parseInt(item.getAttribute('data-index'), 10);
        if (fromIdx === toIdx || isNaN(fromIdx) || isNaN(toIdx)) return;
        try {
          let targetList = [];
          let targetDoc = null;
          if (this.currentTab === 'scenes') {
              targetDoc = canvas.scene;
              if (targetDoc) targetList = [...(targetDoc.getFlag(MODULE_ID, 'imageList') || [])];
          } else if (this.selectedTileId) {
              const tile = canvas.tiles.get(this.selectedTileId);
              if (tile) {
                  targetDoc = tile.document;
                  targetList = [...(targetDoc.getFlag(MODULE_ID, 'imageList') || [])];
              }
          }
          if (!targetDoc) return;
          const [movedImage] = targetList.splice(fromIdx, 1);
          targetList.splice(toIdx, 0, movedImage);
          await targetDoc.setFlag(MODULE_ID, 'imageList', targetList);
        } catch (error) {
          ui.notifications.error("Failed to reorder image.");
        }
      });
    });
  }
}