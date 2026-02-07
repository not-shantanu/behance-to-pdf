const express = require('express');
const puppeteer = require('puppeteer');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Validate Behance URL
function isValidBehanceUrl(url) {
  const behancePattern = /^https?:\/\/(www\.)?behance\.net\/gallery\/\d+\/.+$/;
  return behancePattern.test(url);
}

// Generate PDF from Behance URL
app.post('/api/generate-pdf', async (req, res) => {
  const { url } = req.body;

  if (!url) {
    return res.status(400).json({ error: 'URL is required' });
  }

  if (!isValidBehanceUrl(url)) {
    return res.status(400).json({ 
      error: 'Invalid Behance URL. Please use a URL like: https://www.behance.net/gallery/123456789/Project-Name' 
    });
  }

  let browser;
  
  try {
    console.log(`Starting PDF generation for: ${url}`);
    
    browser = await puppeteer.launch({
      headless: 'new',
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--disable-gpu',
        '--window-size=1920,1080',
        '--single-process'
      ]
    });

    const page = await browser.newPage();
    
    // Set viewport to desktop size
    await page.setViewport({ width: 1920, height: 1080 });
    
    // Set user agent to avoid detection
    await page.setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

    console.log('Navigating to page...');
    
    // Navigate to the page
    await page.goto(url, { 
      waitUntil: 'networkidle2',
      timeout: 60000 
    });

    // Wait for the main project content to load
    await page.waitForSelector('.project-content-wrap, .Project-content, [class*="ProjectContent"]', { timeout: 30000 }).catch(() => {
      console.log('Main content selector not found, continuing anyway...');
    });

    console.log('Page loaded, scrolling to load lazy images...');

    // Scroll to bottom to load all lazy-loaded images
    await autoScroll(page);
    
    // Wait for images to fully load
    await new Promise(resolve => setTimeout(resolve, 3000));

    // Extract project title BEFORE modifying page
    const title = await page.evaluate(() => {
      const titleEl = document.querySelector('.Project-title, .project-title, h1, [class*="ProjectTitle"]');
      return titleEl ? titleEl.textContent.trim() : 'behance-project';
    });

    console.log(`Project title: ${title}`);

    // Extract all project images from #project-modules
    const projectData = await page.evaluate((projectUrl) => {
      const data = {
        images: [],
        videos: []
      };

      // Find the project modules container - this is the main content area
      const projectModules = document.querySelector('#project-modules');
      
      if (!projectModules) {
        console.log('Project modules container not found');
        return data;
      }

      // Get all image modules - these are the actual project images
      const imageModules = projectModules.querySelectorAll('.js-project-module--image');
      
      imageModules.forEach(module => {
        // Find the main image in this module
        const img = module.querySelector('img.ImageElement-image-SRv, img.BeStaticImage-root-INb, img[class*="ImageElement"]');
        
        if (!img) return;

        // Get the highest resolution image from srcset or src
        let src = img.src;
        const srcset = img.getAttribute('srcset');
        
        if (srcset) {
          // Parse srcset and get the highest resolution (usually 1400_webp or fs_webp)
          const srcsetParts = srcset.split(',').map(s => s.trim().split(' ')[0]);
          // Prefer fs_webp (full size) or 1400_webp over max_632
          const fullSize = srcsetParts.find(s => s.includes('fs_webp') || s.includes('1400_webp'));
          if (fullSize) {
            src = fullSize;
          } else if (srcsetParts.length > 0) {
            src = srcsetParts[srcsetParts.length - 1]; // Last one is usually highest res
          }
        }

        if (!src) return;

        // Only include images from behance CDN (project_modules)
        if (!src.includes('behance.net/project_modules')) return;

        // Skip duplicates
        if (data.images.some(i => i.src === src)) return;

        // Check if this is a video module
        const isVideo = module.classList.contains('js-project-module--video') ||
                        module.querySelector('[class*="video"], [class*="Video"], video') !== null;

        data.images.push({
          src: src,
          isVideo: isVideo,
          alt: img.alt || '',
          width: img.getAttribute('width'),
          height: img.getAttribute('height')
        });
      });

      // Also check for video modules specifically
      const videoModules = projectModules.querySelectorAll('.js-project-module--video, [class*="VideoModule"]');
      videoModules.forEach(module => {
        const img = module.querySelector('img');
        if (img && img.src && !data.images.some(i => i.src === img.src)) {
          data.images.push({
            src: img.src,
            isVideo: true,
            alt: img.alt || ''
          });
        }
      });

      return data;
    }, url);

    console.log(`Found ${projectData.images.length} images`);

    if (projectData.images.length === 0) {
      throw new Error('No project images found. The page structure may have changed.');
    }

    // Create a clean HTML page with just the images
    const cleanHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <style>
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
          body {
            background: white;
            font-family: Arial, sans-serif;
          }
          .image-container {
            width: 100%;
            page-break-inside: avoid;
            position: relative;
          }
          .image-container img {
            width: 100%;
            height: auto;
            display: block;
          }
          .video-overlay {
            position: absolute;
            bottom: 20px;
            left: 50%;
            transform: translateX(-50%);
            background: rgba(0,0,0,0.85);
            color: white;
            padding: 14px 28px;
            border-radius: 30px;
            font-size: 14px;
            font-weight: bold;
            text-decoration: none;
            display: flex;
            align-items: center;
            gap: 8px;
            z-index: 10;
          }
          .video-overlay:hover {
            background: rgba(0,0,0,0.95);
          }
          .play-icon {
            width: 0;
            height: 0;
            border-top: 8px solid transparent;
            border-bottom: 8px solid transparent;
            border-left: 12px solid white;
          }
        </style>
      </head>
      <body>
        ${projectData.images.map(img => `
          <div class="image-container">
            <img src="${img.src}" alt="${img.alt}" loading="eager">
            ${img.isVideo ? `
              <a href="${url}" target="_blank" class="video-overlay">
                <span class="play-icon"></span>
                Watch Video on Behance
              </a>
            ` : ''}
          </div>
        `).join('')}
      </body>
      </html>
    `;

    // Navigate to the clean page (don't wait for network - we'll wait for images manually)
    await page.setContent(cleanHtml, { waitUntil: 'domcontentloaded', timeout: 60000 });

    // Wait for all images to load with timeout
    console.log('Waiting for images to load...');
    await page.evaluate(async () => {
      const images = document.querySelectorAll('img');
      const imagePromises = Array.from(images).map(img => {
        if (img.complete && img.naturalHeight !== 0) return Promise.resolve();
        return new Promise((resolve) => {
          img.onload = resolve;
          img.onerror = resolve; // Continue even if image fails
          // Timeout for each image
          setTimeout(resolve, 15000);
        });
      });
      await Promise.all(imagePromises);
    });

    // Additional wait for rendering
    await new Promise(resolve => setTimeout(resolve, 1000));

    console.log('Generating PDF...');

    // Generate PDF
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: {
        top: '0',
        right: '0',
        bottom: '0',
        left: '0'
      },
      preferCSSPageSize: false,
      scale: 1
    });

    await browser.close();

    // Create safe filename
    const safeFilename = title
      .replace(/[^a-z0-9\s-]/gi, '')
      .replace(/\s+/g, '-')
      .substring(0, 100) || 'behance-project';

    console.log('PDF generated successfully!');

    // Send PDF
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.pdf"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);

  } catch (error) {
    console.error('Error generating PDF:', error);
    
    if (browser) {
      await browser.close();
    }
    
    res.status(500).json({ 
      error: 'Failed to generate PDF. Please try again.',
      details: error.message 
    });
  }
});

// Auto-scroll function to load lazy images
async function autoScroll(page) {
  await page.evaluate(async () => {
    await new Promise((resolve) => {
      let totalHeight = 0;
      const distance = 500;
      const timer = setInterval(() => {
        const scrollHeight = document.body.scrollHeight;
        window.scrollBy(0, distance);
        totalHeight += distance;

        if (totalHeight >= scrollHeight + 1000) {
          // Scroll back to top
          window.scrollTo(0, 0);
          clearInterval(timer);
          resolve();
        }
      }, 150);
    });
  });
}

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Behance to PDF service is running' });
});

// Serve the frontend
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`🚀 Behance to PDF server running at http://localhost:${PORT}`);
});
