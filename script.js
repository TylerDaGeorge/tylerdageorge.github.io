const menuButton = document.querySelector('.menu');
const nav = document.querySelector('#nav');
const siteHeader = document.querySelector('.site-header');

if (menuButton && nav && siteHeader) {
  // Keep this breakpoint aligned with the shared header in components.css.
  const mobileNavigation = window.matchMedia('(max-width: 1099px)');
  const closeMenu = () => {
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.setAttribute('aria-label', 'Open navigation');
    nav.classList.remove('open');
    document.body.classList.remove('menu-open');
  };

  const openMenu = () => {
    if (!mobileNavigation.matches) return;
    menuButton.setAttribute('aria-expanded', 'true');
    menuButton.setAttribute('aria-label', 'Close navigation');
    nav.classList.add('open');
    document.body.classList.add('menu-open');
  };

  menuButton.addEventListener('click', () => {
    if (menuButton.getAttribute('aria-expanded') === 'true') closeMenu();
    else openMenu();
  });

  menuButton.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' && mobileNavigation.matches) {
      event.preventDefault();
      openMenu();
      nav.querySelector('a')?.focus();
    }
  });

  nav.addEventListener('click', (event) => {
    if (event.target.closest('a')) closeMenu();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      menuButton.focus();
    }
  });

  document.addEventListener('click', (event) => {
    if (menuButton.getAttribute('aria-expanded') === 'true' && !siteHeader.contains(event.target)) closeMenu();
  });

  // A disclosure menu is not a modal: allow Tab to leave it and close it.
  document.addEventListener('focusin', (event) => {
    if (menuButton.getAttribute('aria-expanded') === 'true' && !siteHeader.contains(event.target)) closeMenu();
  });

  mobileNavigation.addEventListener('change', closeMenu);
  window.addEventListener('pageshow', closeMenu);
  closeMenu();
  siteHeader.setAttribute('data-nav-enhanced', '');
}

document.querySelectorAll('[data-year]').forEach((element) => {
  element.textContent = new Date().getFullYear();
});

const productSelect = document.querySelector('#product');
if (productSelect) {
  const requestedProduct = new URLSearchParams(window.location.search).get('product');
  if (['csc', 'cet', 'custom', 'unsure'].includes(requestedProduct)) {
    productSelect.value = requestedProduct;
  }
}

document.querySelectorAll('[data-cet-gallery]').forEach((gallery) => {
  const images = [
    {
      src: '/assets/Table%201.PNG',
      alt: 'Standard 72 by 30 by 30 inch Eden Clean Environment Table, top isometric view',
    },
    {
      src: '/assets/Table%202.PNG',
      alt: 'Standard 72 by 30 by 30 inch Eden Clean Environment Table, underside isometric view',
    },
    {
      src: '/assets/Table%203.PNG',
      alt: 'Perforated 72 by 30 by 30 inch Eden Clean Environment Table, top isometric view',
    },
  ];
  const image = gallery.querySelector('[data-gallery-image]');
  const indicator = gallery.querySelector('[data-gallery-current]');
  const previousButton = gallery.querySelector('[data-gallery-prev]');
  const nextButton = gallery.querySelector('[data-gallery-next]');
  let currentIndex = 0;

  images.slice(1).forEach(({ src }) => {
    const preload = new Image();
    preload.src = src;
  });

  const showImage = (nextIndex) => {
    currentIndex = (nextIndex + images.length) % images.length;
    image.classList.add('is-changing');

    const updateImage = () => {
      image.src = images[currentIndex].src;
      image.alt = images[currentIndex].alt;
      indicator.textContent = currentIndex + 1;
      image.classList.remove('is-changing');
    };

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) updateImage();
    else window.setTimeout(updateImage, 120);
  };

  previousButton.addEventListener('click', () => showImage(currentIndex - 1));
  nextButton.addEventListener('click', () => showImage(currentIndex + 1));

  gallery.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      showImage(currentIndex - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      showImage(currentIndex + 1);
    }
  });
});

const cetQuoteParams = new URLSearchParams(window.location.search);
if (cetQuoteParams.get('product') === 'cet') {
  const skuInput = document.querySelector('#requested-sku');
  const optionsInput = document.querySelector('#requested-options');
  if (skuInput) skuInput.value = cetQuoteParams.get('sku') || '';
  if (optionsInput) optionsInput.value = ['tabletop','material','width','depth','height','quantity'].map(k => cetQuoteParams.get(k) ? k + ': ' + cetQuoteParams.get(k) : '').filter(Boolean).join(' | ');
}


const cscQuoteParams=new URLSearchParams(window.location.search);
if(cscQuoteParams.get('product')==='csc'&&cscQuoteParams.has('sku')){
 const sku=document.querySelector('#requested-sku'),options=document.querySelector('#requested-options');
 if(sku)sku.value=cscQuoteParams.get('sku')||'';
 if(options)options.value=['width','depth','height','airflow','mount','material','door','shelf','tray','gauge','quantity'].map(k=>cscQuoteParams.has(k)?k+': '+cscQuoteParams.get(k):'').join(' | ');
 const chamber=document.querySelector('#chamber-size');if(chamber)chamber.value=['width','depth','height'].map(k=>cscQuoteParams.get(k)||'').join(' × ')+' in. (internal)';
 const qty=document.querySelector('#quantity');if(qty)qty.value=cscQuoteParams.get('quantity')||'1';
 const details=document.querySelector('#requirements');if(details)details.value='CSC configured options: '+(options?.value||'')+'\nPlease confirm mounting compatibility, final dimensions and performance.';
}
