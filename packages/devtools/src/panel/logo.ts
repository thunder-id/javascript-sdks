// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * The devtools badge: the ThunderID mark over a night sky, in a black ring.
 */
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" aria-hidden="true" focusable="false">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#030f1f"/><stop offset=".6" stop-color="#05213f"/><stop offset="1" stop-color="#0d3f86"/></linearGradient>
<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#3688ff" stop-opacity=".55"/><stop offset="1" stop-color="#3688ff" stop-opacity="0"/></radialGradient>
<clipPath id="disc"><circle cx="128" cy="128" r="106"/></clipPath>
</defs>
<circle cx="128" cy="128" r="126" fill="#000"/>
<g clip-path="url(#disc)">
<rect width="256" height="256" fill="url(#sky)"/>
<circle cx="128" cy="124" r="100" fill="url(#glow)"/>
<path d="M0 214c30-12 58 8 92 0s60-14 92-4 50 6 72-4v50H0z" fill="#0f3f9c" opacity=".7"/>
<path d="M0 230c36-10 64 8 100 2s58-10 88-2 46 4 68 0v26H0z" fill="#030f1f"/>
<g transform="translate(76 54) scale(0.5)">
<path d="M55.4763 26.4391L58.8866 0H0V26.4391H55.4763Z" fill="#E8F4FF"/>
<path d="M39.8438 147.407L49.5455 72.2839H4.9909e-05V256.743H60.5602L80.048 147.407H39.8438Z" fill="#3688FF"/>
<path d="M192.42 59.361C182.782 40.2307 168.929 25.5705 150.903 15.3381C145.501 12.2662 139.761 9.6605 133.703 7.5208L115.401 103.702H159.757L76.2987 256.743H83.3735C109.449 256.743 131.69 251.574 150.14 241.236C168.569 230.897 182.634 216.131 192.356 196.959C202.058 177.765 206.909 154.8 206.909 128.043C206.909 101.286 202.079 78.5123 192.441 59.3821L192.42 59.361Z" fill="#3688FF"/>
</g>
</g>
</svg>`;

export default LOGO_SVG;
