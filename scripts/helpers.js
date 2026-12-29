import { MODULE_ID } from './constants.js';

export function pathsMatch(path1, path2) {
  if (!path1 || !path2) return false;
  try {
    return decodeURIComponent(path1).trim() === decodeURIComponent(path2).trim();
  } catch (e) {
    return path1.trim() === path2.trim();
  }
}

export function getCurrentBackgroundSrc() {
  const scene = canvas.scene;
  if (!scene) return "";
  const activeLevel = scene.levels?.find(l => l.active) || scene.levels?.contents[0];
  return activeLevel ? activeLevel.background.src : scene.background.src;
}

export function normalizePath(path) {
  if (!path) return "";
  try {
    let decoded = path;
    let prev;
    do {
      prev = decoded;
      decoded = decodeURIComponent(decoded);
    } while (decoded !== prev);
    return decoded.trim().replace(/^\/+/, "");
  } catch (err) {
    return path.trim().replace(/^\/+/, "");
  }
}

export function prepareImageContextList(rawImages, currentSrc) {
  const normalizedCurrent = normalizePath(currentSrc);
  return (rawImages || []).map((path) => {
    let decodedPath = path;
    try {
      let prev;
      do {
        prev = decodedPath;
        decodedPath = decodeURIComponent(decodedPath);
      } while (decodedPath !== prev);
    } catch (err) {}

    const fileName = decodedPath.split('/').pop() || "";
    return {
      path,
      decodedPath,
      fileName,
      isActive: normalizedCurrent !== "" && normalizePath(path) === normalizedCurrent
    };
  });
}