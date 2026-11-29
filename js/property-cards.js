const PROPERTY_CARD_BACKGROUNDS = [
  'from-gold-900 via-ink-700 to-ink-950',
  'from-ink-600 via-gold-800 to-ink-950',
  'from-gold-950 via-ink-800 to-gold-700',
];
const PROPERTIES_API_URL = 'https://realtors-pro.free.beeceptor.com/properties';
const GALLERY_API_URL = 'https://realtors-pro.free.beeceptor.com/gallery';
const LOCAL_PROPERTIES_URL = '/data/properties.json';
const LOCAL_GALLERY_URL = '/data/gallery.json';
const GALLERY_PROPERTY_TITLE_ALIASES = {
  'aldea-hortuz': 'aldea-hortus',
};

function normalizePropertyName(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function fetchPropertiesCatalog() {
  try {
    const response = await fetch(PROPERTIES_API_URL);
    if (!response.ok) {
      throw new Error(`El catálogo respondió ${response.status}.`);
    }
    const catalog = await response.json();
    if (!catalog || !Array.isArray(catalog.properties)) {
      throw new Error('El catálogo de propiedades tiene un formato no válido.');
    }
    return catalog;
  } catch (error) {
    console.warn('No se pudo cargar el catálogo remoto; se utilizará el archivo local.', error);
    const response = await fetch(LOCAL_PROPERTIES_URL);
    if (!response.ok) {
      throw new Error(`No se pudo cargar el catálogo local (${response.status}).`);
    }
    const catalog = await response.json();
    if (!catalog || !Array.isArray(catalog.properties)) {
      throw new Error('El catálogo local de propiedades tiene un formato no válido.');
    }
    return catalog;
  }
}

function getPropertyLocationText(property) {
  const location = property.location;
  if (typeof location === 'string') {
    return location;
  }
  if (location && typeof location === 'object') {
    const text = location.name || location.label || location.title || location.address
      || location.description || location.city || location.place;
    if (typeof text === 'string') {
      return text;
    }
  }
  return property.location_description || property.address
    || (location && typeof location === 'object' ? 'Ubicación de la propiedad' : '');
}

function getExplicitPropertyCoordinates(property) {
  const location = property.location;
  if (!location || typeof location !== 'object') {
    return null;
  }

  const parseCoordinate = (value) => (
    typeof value === 'number' || (typeof value === 'string' && value.trim())
      ? Number(value)
      : NaN
  );
  const candidates = [location, location.coordinates, location.coords, location.position];
  for (const candidate of candidates) {
    let latitude;
    let longitude;
    if (Array.isArray(candidate) && candidate.length >= 2) {
      const first = parseCoordinate(candidate[0]);
      const second = parseCoordinate(candidate[1]);
      if (Math.abs(first) <= 90 && Math.abs(second) <= 180
        && Math.abs(second) > 90) {
        latitude = first;
        longitude = second;
      } else {
        longitude = first;
        latitude = second;
      }
    } else if (candidate && typeof candidate === 'object') {
      latitude = parseCoordinate(candidate.latitude ?? candidate.latitud ?? candidate.lat);
      longitude = parseCoordinate(candidate.longitude ?? candidate.longitud ?? candidate.lon ?? candidate.lng);
    }
    if (Number.isFinite(latitude) && Math.abs(latitude) <= 90
      && Number.isFinite(longitude) && Math.abs(longitude) <= 180) {
      return { latitude, longitude, approximate: false };
    }
  }
  return null;
}

async function loadGalleryImages() {
  try {
    let response;
    try {
      response = await fetch(GALLERY_API_URL);
      if (!response.ok) {
        throw new Error(`La galería respondió ${response.status}.`);
      }
    } catch (error) {
      console.warn('No se pudo cargar la galería remota; se utilizará el archivo local.', error);
      response = await fetch(LOCAL_GALLERY_URL);
    }
    if (!response.ok) {
      throw new Error(`No se pudo cargar la galería de imágenes (${response.status}).`);
    }

    const gallery = await response.json();
    if (!gallery || !Array.isArray(gallery.images)) {
      throw new Error('La galería de imágenes tiene un formato no válido.');
    }

    const images = new Map();
    gallery.images.forEach((image) => {
      if (!image || typeof image.title !== 'string' || typeof image.url !== 'string') {
        return;
      }

      try {
        const url = new URL(image.url);
        if (url.protocol === 'https:' || url.protocol === 'http:') {
          const imageTitle = normalizePropertyName(image.title);
          const propertyName = GALLERY_PROPERTY_TITLE_ALIASES[imageTitle] || imageTitle;
          images.set(propertyName, url.href);
        }
      } catch (error) {
        console.warn('Se omitió una imagen con una URL no válida:', error);
      }
    });
    return images;
  } catch (error) {
    console.error('Error al cargar las imágenes de las propiedades:', error);
    return new Map();
  }
}

function createPropertyDetail(text) {
  const detail = document.createElement('li');
  detail.textContent = text;
  return detail;
}

function getYouTubeVideoId(url) {
  if (typeof url !== 'string') {
    return null;
  }

  try {
    const parsedUrl = new URL(url);
    const host = parsedUrl.hostname.toLowerCase();
    let videoId = null;

    if (host === 'youtu.be') {
      videoId = parsedUrl.pathname.split('/').filter(Boolean)[0];
    } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host)) {
      videoId = parsedUrl.pathname === '/watch'
        ? parsedUrl.searchParams.get('v')
        : parsedUrl.pathname.split('/').filter(Boolean).pop();
    }

    return videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? videoId : null;
  } catch {
    return null;
  }
}

function createYouTubePreview(videoId) {
  const parameters = new URLSearchParams({
    autoplay: '1',
    controls: '0',
    loop: '1',
    mute: '1',
    playlist: videoId,
    playsinline: '1',
    rel: '0',
  });
  const frame = document.createElement('iframe');
  frame.className = 'property-card-video';
  frame.src = `https://www.youtube-nocookie.com/embed/${videoId}?${parameters.toString()}`;
  frame.title = 'Vista previa del video de la propiedad';
  frame.allow = 'autoplay; encrypted-media';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  return frame;
}

function createPropertyCard(property, index, layout, galleryImages) {
  const specs = property.technical_specs;
  const area = specs.total_area || specs.area || specs.built_area;
  const price = specs.reference_price || specs.starting_price || 'Precio por confirmar';
  const details = [
    Number.isFinite(specs.bedrooms) ? `${specs.bedrooms} rec.` : null,
    Number.isFinite(specs.bathrooms) ? `${specs.bathrooms} baños` : null,
    Number.isFinite(specs.parking)
      ? `${specs.parking} ${specs.parking === 1 ? 'estacionamiento' : 'estacionamientos'}`
      : null,
    area || null,
  ].filter(Boolean);

  const card = document.createElement('article');
  card.className = layout === 'featured'
    ? 'group/card bg-ink-800 border border-gold-400/10 rounded-lg overflow-hidden hover:border-gold-400/50 hover:shadow-gold transition'
    : 'rounded-lg border border-gold-400/15 bg-ink-800 p-6';

  const propertyLink = document.createElement('a');
  const slug = property.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  propertyLink.href = `/property/?slug=${encodeURIComponent(slug)}`;
  propertyLink.className = 'block h-full';
  propertyLink.setAttribute('aria-label', `Ver detalles de ${property.name}`);

  if (layout === 'featured') {
    const visual = document.createElement('div');
    visual.className = `relative h-56 bg-gradient-to-br ${PROPERTY_CARD_BACKGROUNDS[index % PROPERTY_CARD_BACKGROUNDS.length]}`;
    const firstVideo = Array.isArray(property.videos)
      ? property.videos.find((video) => video && getYouTubeVideoId(video.url))
      : null;

    const type = document.createElement('span');
    type.className = 'property-card-badge absolute top-4 left-4 bg-ink-950/80 border border-gold-400/50 text-gold-200 text-[0.65rem] font-semibold uppercase tracking-wider px-3 py-1 rounded-sm';
    type.textContent = specs.type || 'Propiedad';

    const priceLabel = document.createElement('span');
    priceLabel.className = 'property-card-price property-card-badge absolute bottom-4 right-4 font-display text-2xl text-gold-200';
    priceLabel.textContent = price;
    visual.append(type, priceLabel);

    const imageUrl = galleryImages.get(normalizePropertyName(property.name));
    if (imageUrl) {
      const image = document.createElement('img');
      image.className = 'property-card-image';
      image.src = imageUrl;
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.setAttribute('aria-hidden', 'true');
      visual.prepend(image);
    }

    if (firstVideo) {
      let previewFrame = null;
      const startPreview = () => {
        if (!previewFrame) {
          previewFrame = createYouTubePreview(getYouTubeVideoId(firstVideo.url));
          visual.prepend(previewFrame);
        }
      };
      const stopPreview = () => {
        if (previewFrame) {
          previewFrame.remove();
          previewFrame = null;
        }
      };

      visual.addEventListener('mouseenter', startPreview);
      visual.addEventListener('mouseleave', () => {
        if (!propertyLink.matches(':focus-within')) {
          stopPreview();
        }
      });
      propertyLink.addEventListener('focusin', startPreview);
      propertyLink.addEventListener('focusout', () => {
        if (!visual.matches(':hover')) {
          stopPreview();
        }
      });
    }

    const content = document.createElement('div');
    content.className = 'p-6 space-y-3';
    const location = document.createElement('p');
    location.className = 'text-xs uppercase tracking-wider text-gold-400';
    location.textContent = getPropertyLocationText(property);

    const name = document.createElement('h3');
    name.className = 'font-display text-2xl text-gold-50 group-hover/card:text-gold-300 transition';
    name.textContent = property.name;

    const detailList = document.createElement('ul');
    detailList.className = 'flex flex-wrap gap-x-5 gap-y-2 text-sm text-gold-100/60 pt-2 border-t border-gold-400/10';
    details.forEach((detail) => detailList.appendChild(createPropertyDetail(detail)));
    content.append(location, name, detailList);
    propertyLink.append(visual, content);
    card.appendChild(propertyLink);
    return card;
  }

  const location = document.createElement('p');
  location.className = 'text-xs uppercase tracking-wider text-gold-400';
  location.textContent = getPropertyLocationText(property);

  const name = document.createElement('h3');
  name.className = 'mt-3 font-display text-2xl text-gold-100';
  name.textContent = property.name;

  const detailList = document.createElement('ul');
  detailList.className = 'mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm text-gold-100/60';
  details.forEach((detail) => detailList.appendChild(createPropertyDetail(detail)));

  const priceLabel = document.createElement('p');
  priceLabel.className = 'mt-5 font-display text-2xl text-gold-300';
  priceLabel.textContent = price;

  propertyLink.append(location, name, detailList, priceLabel);
  card.appendChild(propertyLink);
  return card;
}

const PROPERTY_FILTERS = [
  { key: 'price', label: 'Precio', format: (value) => `$${Math.round(value).toLocaleString('es-MX')} MXN` },
  { key: 'area', label: 'Área', format: (value) => `${value.toLocaleString('es-MX', { maximumFractionDigits: 2 })} m²` },
  { key: 'bedrooms', label: 'Recámaras', format: (value) => Number(value).toLocaleString('es-MX') },
  { key: 'bathrooms', label: 'Baños', format: (value) => Number(value).toLocaleString('es-MX') },
];
const NOMINATIM_API_URL = 'https://nominatim.openstreetmap.org/search';
const PROPERTY_COORDINATE_CACHE_PREFIX = 'realtors-pro-property-coordinate:';
const PROPERTY_MAP_DEFAULT_CENTER = [20.72, -105.18];

function getPropertyMetricValues(property, key) {
  const specs = property.technical_specs || {};
  if (key === 'price') {
    const price = specs.reference_price || specs.starting_price;
    if (typeof price !== 'string' && typeof price !== 'number') {
      return [];
    }
    return String(price).replace(/,/g, '').match(/\d+(?:\.\d+)?/g)?.map(Number) || [];
  }
  if (key === 'area') {
    const area = specs.total_area || specs.area || specs.built_area;
    if (typeof area !== 'string' && typeof area !== 'number') {
      return [];
    }
    return String(area).replace(/,/g, '').match(/\d+(?:\.\d+)?/g)?.map(Number) || [];
  }

  const value = specs[key];
  return Number.isFinite(value) ? [value] : [];
}

function createPropertyRangeFilter(container, properties, config, onChange) {
  const points = [...new Set(properties.flatMap((property) =>
    getPropertyMetricValues(property, config.key)
  ))].sort((a, b) => a - b);
  if (points.length === 0) {
    return null;
  }

  let domainMin = points[0];
  let domainMax = points[points.length - 1];
  if (domainMin === domainMax) {
    domainMin -= 1;
    domainMax += 1;
  }

  const state = { min: domainMin, max: domainMax };
  const field = document.createElement('div');
  field.className = 'property-range-filter';
  const heading = document.createElement('div');
  heading.className = 'property-range-heading';
  const label = document.createElement('span');
  label.textContent = config.label;
  const valueLabel = document.createElement('output');
  valueLabel.className = 'property-range-values';
  heading.append(label, valueLabel);

  const track = document.createElement('div');
  track.className = 'property-range-track';
  const selection = document.createElement('span');
  selection.className = 'property-range-selection';
  const markers = document.createElement('div');
  markers.className = 'property-range-markers';
  markers.setAttribute('aria-hidden', 'true');
  points.forEach((point) => {
    const marker = document.createElement('span');
    marker.className = 'property-range-marker';
    marker.style.left = `${((point - domainMin) / (domainMax - domainMin)) * 100}%`;
    const propertyNames = properties
      .filter((property) => getPropertyMetricValues(property, config.key).includes(point))
      .map((property) => property.name);
    marker.title = `${config.format(point)}: ${propertyNames.join(', ')}`;
    markers.appendChild(marker);
  });

  const lowerInput = document.createElement('input');
  lowerInput.type = 'range';
  lowerInput.className = 'property-range-input';
  lowerInput.min = String(domainMin);
  lowerInput.max = String(domainMax);
  lowerInput.step = 'any';
  lowerInput.value = String(state.min);
  lowerInput.setAttribute('aria-label', `Mínimo de ${config.label}`);
  const upperInput = document.createElement('input');
  upperInput.type = 'range';
  upperInput.className = 'property-range-input';
  upperInput.min = String(domainMin);
  upperInput.max = String(domainMax);
  upperInput.step = 'any';
  upperInput.value = String(state.max);
  upperInput.setAttribute('aria-label', `Máximo de ${config.label}`);

  const endpoints = document.createElement('div');
  endpoints.className = 'property-range-endpoints';
  const minimumLabel = document.createElement('span');
  minimumLabel.textContent = config.format(points[0]);
  const maximumLabel = document.createElement('span');
  maximumLabel.textContent = config.format(points[points.length - 1]);
  endpoints.append(minimumLabel, maximumLabel);
  track.append(selection, markers, lowerInput, upperInput);
  field.append(heading, track, endpoints);
  container.appendChild(field);

  const update = () => {
    valueLabel.textContent = `${config.format(state.min)} – ${config.format(state.max)}`;
    const left = ((state.min - domainMin) / (domainMax - domainMin)) * 100;
    const right = ((state.max - domainMin) / (domainMax - domainMin)) * 100;
    selection.style.left = `${left}%`;
    selection.style.width = `${right - left}%`;
    lowerInput.value = String(state.min);
    upperInput.value = String(state.max);
    lowerInput.style.zIndex = state.min > domainMin ? '3' : '2';
    upperInput.style.zIndex = state.max < domainMax ? '3' : '2';
  };
  lowerInput.addEventListener('input', () => {
    state.min = Math.min(Number(lowerInput.value), state.max);
    update();
    onChange();
  });
  upperInput.addEventListener('input', () => {
    state.max = Math.max(Number(upperInput.value), state.min);
    update();
    onChange();
  });
  update();

  return {
    state,
    domainMin,
    domainMax,
    set(min, max) {
      state.min = min;
      state.max = max;
      update();
    },
    reset() {
      state.min = domainMin;
      state.max = domainMax;
      update();
    },
  };
}

function getPropertyCoordinateCacheKey(property) {
  const locationText = getPropertyLocationText(property);
  return `${PROPERTY_COORDINATE_CACHE_PREFIX}${normalizePropertyName(property.name)}:${normalizePropertyName([property.address, locationText].filter(Boolean).join(' '))}`;
}

function readCachedPropertyCoordinates(property) {
  try {
    const cached = localStorage.getItem(getPropertyCoordinateCacheKey(property));
    if (cached) {
      const coordinates = JSON.parse(cached);
      if (Number.isFinite(coordinates.latitude) && Number.isFinite(coordinates.longitude)) {
        return { ...coordinates, approximate: coordinates.approximate !== false };
      }
    }
  } catch (error) {
    console.warn('No se pudo leer la caché local de ubicaciones:', error);
  }
  return null;
}

async function geocodeProperty(property, cachedCoordinates, searchLocation) {
  const explicitCoordinates = getExplicitPropertyCoordinates(property);
  if (explicitCoordinates) {
    return explicitCoordinates;
  }
  const cached = cachedCoordinates || readCachedPropertyCoordinates(property);
  if (cached) {
    return cached;
  }

  const locationText = getPropertyLocationText(property);
  const searchQueries = new Set();
  const addressQuery = [property.address, locationText, 'México']
    .filter(Boolean)
    .join(', ');
  if (addressQuery) {
    searchQueries.add(addressQuery);
  }
  const locationParts = locationText.split(/[,/]/).map((part) => part.trim()).filter(Boolean);
  locationParts.slice(0, 3).forEach((_, index) => {
    searchQueries.add([...locationParts.slice(index), 'México'].join(', '));
  });

  let coordinates = null;
  for (const query of searchQueries) {
    coordinates = await searchLocation(query);
    if (coordinates) {
      break;
    }
  }
  if (!coordinates) {
    return null;
  }

  coordinates.approximate = true;
  try {
    localStorage.setItem(
      getPropertyCoordinateCacheKey(property),
      JSON.stringify(coordinates),
    );
  } catch (error) {
    console.warn('No se pudo guardar la ubicación en la caché local:', error);
  }
  return coordinates;
}

function createPropertyFilters(properties, selectedLocations, renderCards) {
  const toggleButton = document.getElementById('property-filters-toggle');
  const layout = document.querySelector('.property-catalog-layout');
  const sidebar = document.getElementById('property-filters-sidebar');
  const filterPanel = document.getElementById('property-filters-panel');
  const activeFiltersContainer = document.getElementById('property-active-filters');
  const activeFilterTags = document.getElementById('property-active-filter-tags');
  if (!toggleButton || !layout || !sidebar || !filterPanel) {
    return { filter: (items) => items };
  }

  let isMobileDialogOpen = false;
  let mobileDraftSnapshot = null;
  const onFilterChange = () => {
    if (!isMobileDialogOpen) {
      renderCards();
      renderActiveFilterTags();
    }
  };
  const ranges = new Map();
  const rangeContainer = document.getElementById('property-filter-ranges');
  PROPERTY_FILTERS.forEach((config) => {
    const range = createPropertyRangeFilter(rangeContainer, properties, config, onFilterChange);
    if (range) {
      ranges.set(config.key, range);
    }
  });

  const clearLocationButton = document.getElementById('property-map-clear');
  const locationOptions = document.getElementById('property-map-location-options');
  let map;
  let mapLoadPromise;
  let mapResizeObserver;
  let lastGeocodeRequestAt = 0;
  const propertyMarkers = [];

  const renderActiveFilterTags = () => {
    if (!activeFiltersContainer) {
      return;
    }
    const tags = [];
    ranges.forEach((range, key) => {
      const { state, domainMin, domainMax } = range;
      if (state.min === domainMin && state.max === domainMax) {
        return;
      }
      const config = PROPERTY_FILTERS.find((item) => item.key === key);
      if (config) {
        tags.push({
          type: 'range',
          key,
          label: `${config.label}: ${config.format(state.min)} – ${config.format(state.max)}`,
          removeLabel: `Quitar filtro de ${config.label}`,
        });
      }
    });
    selectedLocations.forEach((key) => {
      const property = properties.find((item) => normalizePropertyName(item.name) === key);
      if (property) {
        tags.push({
          type: 'location',
          key,
          label: `Ubicación: ${property.name}`,
          removeLabel: `Quitar filtro de ubicación ${property.name}`,
        });
      }
    });

    const tagElements = tags.map((tag) => {
      const chip = document.createElement('span');
      chip.className = 'property-active-filter';
      const label = document.createElement('span');
      label.textContent = tag.label;
      chip.appendChild(label);

      const removeButton = document.createElement('button');
      removeButton.className = 'property-active-filter-remove';
      removeButton.type = 'button';
      removeButton.dataset.filterType = tag.type;
      removeButton.dataset.filterKey = tag.key;
      removeButton.setAttribute('aria-label', tag.removeLabel);
      removeButton.textContent = '×';
      const removeFilter = (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!activeFiltersContainer.contains(removeButton)) {
          return;
        }
        if (tag.type === 'range') {
          ranges.get(tag.key)?.reset();
        } else if (tag.type === 'location') {
          selectedLocations.delete(tag.key);
          updateLocationControls();
        }
        renderCards();
        renderActiveFilterTags();
      };
      removeButton.addEventListener('pointerup', removeFilter);
      removeButton.addEventListener('click', removeFilter);
      chip.appendChild(removeButton);
      return chip;
    });
    (activeFilterTags || activeFiltersContainer).replaceChildren(...tagElements);
    activeFiltersContainer.hidden = tags.length === 0;
  };

  const updateLocationControls = () => {
    clearLocationButton.classList.toggle('hidden', selectedLocations.size === 0);
    locationOptions?.querySelectorAll('button[data-location-key]').forEach((button) => {
      button.setAttribute('aria-pressed', String(selectedLocations.has(button.dataset.locationKey)));
    });
    propertyMarkers.forEach(({ marker, key, approximate, updatePopupButton }) => {
      marker.setStyle({
        color: selectedLocations.has(key) ? '#f5edd0' : (approximate ? '#e2c56b' : '#d4af37'),
        fillColor: selectedLocations.has(key) ? '#d4af37' : (approximate ? '#a67c24' : '#855f1f'),
        radius: selectedLocations.has(key) ? 10 : 8,
      });
      updatePopupButton();
    });
  };
  const setLocationSelected = (property, isSelected) => {
    const key = normalizePropertyName(property.name);
    if (isSelected) {
      selectedLocations.add(key);
    } else {
      selectedLocations.delete(key);
    }
    updateLocationControls();
    onFilterChange();
  };
  const toggleLocation = (property) => {
    const key = normalizePropertyName(property.name);
    setLocationSelected(property, !selectedLocations.has(key));
  };
  if (locationOptions) {
    locationOptions.replaceChildren(...properties.map((property) => {
      const option = document.createElement('button');
      option.className = 'property-map-location-option';
      option.type = 'button';
      option.dataset.locationKey = normalizePropertyName(property.name);
      option.setAttribute('aria-pressed', 'false');
      option.textContent = property.name;
      option.addEventListener('click', () => {
        setLocationSelected(property, !selectedLocations.has(option.dataset.locationKey));
      });
      return option;
    }));
  }

  const searchLocation = async (query) => {
    const elapsed = Date.now() - lastGeocodeRequestAt;
    if (elapsed < 1100) {
      await new Promise((resolve) => setTimeout(resolve, 1100 - elapsed));
    }

    const url = new URL(NOMINATIM_API_URL);
    url.search = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      limit: '1',
      addressdetails: '1',
      countrycodes: 'mx',
    }).toString();
    lastGeocodeRequestAt = Date.now();
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`El servicio de geocodificación respondió ${response.status}.`);
    }
    const results = await response.json();
    if (!Array.isArray(results) || results.length === 0) {
      return null;
    }

    const latitude = Number(results[0].lat);
    const longitude = Number(results[0].lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return null;
    }
    return { latitude, longitude, approximate: true };
  };

  const waitForSidebarExpansion = () => new Promise((resolve) => {
    let resolved = false;
    const finish = () => {
      if (resolved) {
        return;
      }
      resolved = true;
      sidebar.removeEventListener('transitionend', onTransitionEnd);
      window.clearTimeout(timeoutId);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(resolve);
      });
    };
    const onTransitionEnd = (event) => {
      if (event.target === sidebar && ['width', 'flex-basis'].includes(event.propertyName)) {
        finish();
      }
    };

    sidebar.addEventListener('transitionend', onTransitionEnd);
    const timeoutId = window.setTimeout(finish, 350);
  });

  const observeMapSize = () => {
    if (mapResizeObserver || !window.ResizeObserver) {
      return;
    }
    mapResizeObserver = new window.ResizeObserver(() => {
      if (map && document.getElementById('property-map').clientWidth > 0) {
        map.invalidateSize({ pan: false });
      }
    });
    mapResizeObserver.observe(document.getElementById('property-map'));
  };

  const loadPropertyMap = async () => {
    if (mapLoadPromise) {
      return mapLoadPromise;
    }
    if (!window.L) {
      console.warn('No se pudo cargar el mapa. Revisa tu conexión e inténtalo nuevamente.');
      return;
    }

    const mapContainer = document.getElementById('property-map');
    if (mapContainer.clientWidth === 0 || mapContainer.clientHeight === 0) {
      throw new Error('El contenedor del mapa no tiene dimensiones visibles.');
    }

    try {
      map = window.L.map(mapContainer).setView(PROPERTY_MAP_DEFAULT_CENTER, 10);
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
    } catch (error) {
      if (map) {
        map.remove();
        map = null;
      }
      throw error;
    }
    observeMapSize();
    console.warn('Buscando las ubicaciones de las propiedades...');
    mapLoadPromise = (async () => {
      const locatedProperties = [];
      let failedGeocodes = 0;
      let propertyIndex = 0;
      for (const property of properties) {
        propertyIndex += 1;
        console.warn(`Buscando ubicación ${propertyIndex} de ${properties.length}: ${property.name}...`);
        try {
          const cachedCoordinates = readCachedPropertyCoordinates(property);
          const coordinates = await geocodeProperty(property, cachedCoordinates, searchLocation);
          if (coordinates) {
            locatedProperties.push({ property, coordinates });
          } else {
            failedGeocodes += 1;
          }
        } catch (error) {
          failedGeocodes += 1;
          console.warn(`No se pudo ubicar ${property.name} en el mapa:`, error);
        }
      }

      locatedProperties.forEach(({ property, coordinates }) => {
        const key = normalizePropertyName(property.name);
        const approximate = coordinates.approximate !== false;
        const marker = window.L.circleMarker(
          [coordinates.latitude, coordinates.longitude],
          {
            radius: 8,
            color: approximate ? '#e2c56b' : '#d4af37',
            weight: 2,
            fillColor: approximate ? '#a67c24' : '#855f1f',
            fillOpacity: 0.95,
          },
        ).addTo(map);
        marker.on('click', () => toggleLocation(property));

        const popup = document.createElement('div');
        popup.className = 'property-map-popup';
        const title = document.createElement('strong');
        title.textContent = property.name;
        const precision = document.createElement('p');
        precision.className = 'property-map-precision';
        precision.textContent = approximate ? 'Ubicación aproximada' : 'Ubicación exacta';
        const address = document.createElement('p');
        address.textContent = property.address
          || getPropertyLocationText(property)
          || 'Ubicación de la propiedad';
        const selectButton = document.createElement('button');
        selectButton.type = 'button';
        const updateButton = () => {
          selectButton.textContent = selectedLocations.has(key)
            ? 'Quitar filtro de esta propiedad'
            : 'Filtrar por esta propiedad';
        };
        updateButton();
        selectButton.addEventListener('click', (event) => {
          window.L.DomEvent.stopPropagation(event);
          toggleLocation(property);
          updateButton();
        });
        popup.append(title, precision, address, selectButton);
        marker.bindPopup(popup, { className: 'property-map-popup' });
        propertyMarkers.push({ marker, key, approximate, updatePopupButton: updateButton });
      });

      if (locatedProperties.length > 1) {
        const bounds = window.L.latLngBounds(locatedProperties.map(({ coordinates }) =>
          [coordinates.latitude, coordinates.longitude]
        ));
        map.fitBounds(bounds, { padding: [24, 24], maxZoom: 12 });
      } else if (locatedProperties.length === 1) {
        const { coordinates } = locatedProperties[0];
        map.setView([coordinates.latitude, coordinates.longitude], 13);
      }
      updateLocationControls();
      const exactCount = locatedProperties.filter(({ coordinates }) =>
        coordinates.approximate === false
      ).length;
      const approximateCount = locatedProperties.length - exactCount;
      console.warn(locatedProperties.length
        ? `Ubicaciones: ${exactCount} exactas y ${approximateCount} aproximadas.${failedGeocodes ? ` No se pudieron ubicar ${failedGeocodes}.` : ''}`
        : 'No fue posible obtener ubicaciones para mostrar en el mapa.');
      if (failedGeocodes) {
        console.warn(`${failedGeocodes} propiedades no pudieron geocodificarse.`);
      }
    })();
    await mapLoadPromise;
  };

  const setFilterPanelOpenState = (isOpen) => {
    toggleButton.setAttribute('aria-expanded', String(isOpen));
    filterPanel.hidden = !isOpen;
  };
  const restoreMobileDraft = () => {
    if (!mobileDraftSnapshot) {
      return;
    }
    mobileDraftSnapshot.ranges.forEach(({ key, min, max }) => {
      ranges.get(key)?.set(min, max);
    });
    selectedLocations.clear();
    mobileDraftSnapshot.locations.forEach((key) => selectedLocations.add(key));
    mobileDraftSnapshot = null;
    updateLocationControls();
  };
  const closeMobileDialog = (applyChanges) => {
    if (applyChanges) {
      mobileDraftSnapshot = null;
    } else {
      restoreMobileDraft();
    }
    isMobileDialogOpen = false;
    sidebar.close();
    setFilterPanelOpenState(false);
    renderCards();
    renderActiveFilterTags();
  };
  const openFilterPanel = () => {
    const isMobile = window.matchMedia('(max-width: 767px)').matches;
    setFilterPanelOpenState(true);
    if (isMobile) {
      mobileDraftSnapshot = {
        ranges: [...ranges.entries()].map(([key, range]) => ({
          key,
          min: range.state.min,
          max: range.state.max,
        })),
        locations: [...selectedLocations],
      };
      isMobileDialogOpen = true;
      sidebar.showModal();
    } else {
      layout.classList.add('filters-open');
      sidebar.show();
    }

    waitForSidebarExpansion().then(() => {
      if (sidebar.open) {
        return loadPropertyMap();
      }
      return null;
    }).then(() => {
      if (map && sidebar.open) {
        map.invalidateSize({ pan: false });
      }
    }).catch((error) => {
      console.warn('Ocurrió un error al cargar el mapa de propiedades.', error);
    });
  };
  const closeFilterPanel = () => {
    if (isMobileDialogOpen) {
      closeMobileDialog(false);
      return;
    }
    layout.classList.remove('filters-open');
    sidebar.close();
    setFilterPanelOpenState(false);
  };

  toggleButton.addEventListener('click', () => {
    if (sidebar.open) {
      closeFilterPanel();
    } else {
      openFilterPanel();
    }
  });
  document.getElementById('property-filters-close')?.addEventListener('click', () => {
    closeMobileDialog(false);
  });
  document.getElementById('property-filters-cancel')?.addEventListener('click', () => {
    closeMobileDialog(false);
  });
  document.getElementById('property-filters-apply')?.addEventListener('click', () => {
    closeMobileDialog(true);
  });
  sidebar.addEventListener('cancel', (event) => {
    if (isMobileDialogOpen) {
      event.preventDefault();
      closeMobileDialog(false);
    }
  });
  sidebar.addEventListener('click', (event) => {
    if (isMobileDialogOpen && event.target === sidebar) {
      closeMobileDialog(false);
    }
  });
  clearLocationButton.addEventListener('click', () => {
    selectedLocations.clear();
    updateLocationControls();
    onFilterChange();
  });
  document.getElementById('property-filters-reset').addEventListener('click', () => {
    ranges.forEach((range) => range.reset());
    selectedLocations.clear();
    updateLocationControls();
    onFilterChange();
  });

  return {
    filter(items) {
      return items.filter((property) => {
        for (const [key, range] of ranges) {
          const { state, domainMin, domainMax } = range;
          const isActive = state.min > domainMin || state.max < domainMax;
          if (isActive) {
            const values = getPropertyMetricValues(property, key);
            if (values.length === 0
              || Math.max(...values) < state.min
              || Math.min(...values) > state.max) {
              return false;
            }
          }
        }
        return true;
      });
    },
  };
}

async function renderPropertyCards() {
  const containers = document.querySelectorAll('[data-property-cards]');
  if (containers.length === 0) {
    return;
  }

  const statuses = document.querySelectorAll('[data-property-status]');
  try {
    const galleryImagesPromise = loadGalleryImages();
    const catalog = await fetchPropertiesCatalog();
    if (catalog.properties.length === 0) {
      statuses.forEach((status) => {
        status.textContent = 'No hay propiedades disponibles.';
      });
      return;
    }

    catalog.properties.forEach((property, index) => {
      if (!property || typeof property.name !== 'string'
        || (!getPropertyLocationText(property) && !getExplicitPropertyCoordinates(property))
        || !property.technical_specs || typeof property.technical_specs !== 'object') {
        throw new Error(`La propiedad ${index + 1} no tiene los datos necesarios para mostrarse.`);
      }
    });

    const galleryImages = await galleryImagesPromise;
    if (window.fbq) {
      const propertyIds = catalog.properties
        .filter((property) => property && property.name)
        .map((property) => normalizePropertyName(property.name));
      window.fbq('track', 'ViewContent', {
        content_ids: propertyIds,
        content_type: 'product',
        content_name: 'Catálogo de propiedades',
        content_category: 'Real Estate',
        contents: propertyIds.map((id) => ({ id, quantity: 1 })),
      });
    }
    const selectedLocations = new Set();
    let filterController;
    const renderCards = () => {
      const locationFilteredProperties = selectedLocations.size
        ? catalog.properties.filter((property) =>
          selectedLocations.has(normalizePropertyName(property.name))
        )
        : catalog.properties;
      const visibleProperties = filterController
        ? filterController.filter(locationFilteredProperties)
        : locationFilteredProperties;
      containers.forEach((container) => {
        const fragment = document.createDocumentFragment();
        visibleProperties.forEach((property) => {
          const index = catalog.properties.indexOf(property);
          fragment.appendChild(createPropertyCard(
            property,
            index,
            container.dataset.propertyCards,
            galleryImages,
          ));
        });
        container.replaceChildren(fragment);
      });
      const count = document.getElementById('property-filter-count');
      const empty = document.getElementById('property-filter-empty');
      if (count) {
        count.textContent = `Mostrando ${visibleProperties.length} de ${catalog.properties.length} propiedades.`;
        count.classList.remove('hidden');
      }
      if (empty) {
        empty.classList.toggle('hidden', visibleProperties.length > 0);
      }
    };
    filterController = createPropertyFilters(catalog.properties, selectedLocations, renderCards);
    renderCards();
    statuses.forEach((status) => status.remove());
  } catch (error) {
    console.error('Error al cargar las tarjetas de propiedades:', error);
    statuses.forEach((status) => {
      status.textContent = 'No fue posible cargar las propiedades. Intenta nuevamente más tarde.';
      status.classList.remove('hidden');
    });
  }
}

renderPropertyCards();
