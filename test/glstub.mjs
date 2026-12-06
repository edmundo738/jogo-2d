// Minimal fake WebGL2 context, just enough for Three.js to boot headlessly.
export function makeGLStub() {
  const state = {};
  const GL = {
    // strings
    VERSION: 0x1F02,
    SHADING_LANGUAGE_VERSION: 0x8B8C,
    VENDOR: 0x1F00,
    RENDERER: 0x1F01,
    // enums three calls as properties
    VERTEX_SHADER: 0x8B31,
    FRAGMENT_SHADER: 0x8B30,
    HIGH_FLOAT: 0x8DF2,
    MEDIUM_FLOAT: 0x8DF1,
    LOW_FLOAT: 0x8DF0,
    HIGH_INT: 0x8DF5,
    MEDIUM_INT: 0x8DF4,
    LOW_INT: 0x8DF3,
    MAX_TEXTURE_SIZE: 0x0D33,
    MAX_CUBE_MAP_TEXTURE_SIZE: 0x851C,
    MAX_TEXTURE_IMAGE_UNITS: 0x8872,
    MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8B4C,
    MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8B4D,
    MAX_VERTEX_UNIFORM_VECTORS: 0x8DFB,
    MAX_FRAGMENT_UNIFORM_VECTORS: 0x8DFD,
    MAX_VARYING_VECTORS: 0x8DFC,
    MAX_ATTRIBUTES: 0x8869,
    MAX_SAMPLES: 0x8D57,
    MAX_RENDERBUFFER_SIZE: 0x84E8,
    MAX_VIEWPORT_DIMS: 0x0D3A,
    DEPTH_BITS: 0x0D56,
    STENCIL_BITS: 0x0D57,
    ARRAY_BUFFER: 0x8892,
    ELEMENT_ARRAY_BUFFER: 0x8893,
    ARRAY_BUFFER_BINDING: 0x8894,
    ELEMENT_ARRAY_BUFFER_BINDING: 0x8895,
    UNPACK_ALIGNMENT: 0x0CF5,
    UNPACK_ROW_LENGTH: 0x0CF2,
    UNPACK_SKIP_ROWS: 0x0CF3,
    UNPACK_SKIP_PIXELS: 0x0CF4,
    UNPACK_FLIP_Y_WEBGL: 0x9240,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
    UNPACK_COLORSPACE_CONVERSION_WEBGL: 0x9243,
    IMPLEMENTATION_COLOR_READ_FORMAT: 0x8B9B,
    IMPLEMENTATION_COLOR_READ_TYPE: 0x8B9A,
    MAX_UNIFORM_BUFFER_BINDINGS: 0x8A2F,
    MAX_UNIFORM_BLOCK_SIZE: 0x8A30,
    UNIFORM_BUFFER: 0x8A11,
    UNIFORM_BUFFER_OFFSET_ALIGNMENT: 0x8A34,
    MAX_ARRAY_TEXTURE_LAYERS: 0x88FF,
    MAX_3D_TEXTURE_SIZE: 0x8073,
    TIMESTAMP_EXT: 0x8E28,
    GPU_DISJOINT_EXT: 0x8FBB,
    MAX_CLIENT_WAIT_TIMEOUT_WEBGL: 0x9247,
    NO_ERROR: 0,
    SCISSOR_TEST: 0x0C11,
    DEPTH_TEST: 0x0B71,
    STENCIL_TEST: 0x0B90,
    BLEND: 0x0BE2,
    CULL_FACE: 0x0B44,
    FRAMEBUFFER: 0x8D40,
    FRAMEBUFFER_BINDING: 0x8CA6,
    DRAW_FRAMEBUFFER: 0x8CA9,
    DRAW_FRAMEBUFFER_BINDING: 0x8CA6,
    READ_FRAMEBUFFER: 0x8CA8,
    READ_FRAMEBUFFER_BINDING: 0x8CAA,
    MAX_DRAW_BUFFERS: 0x8824,
    DRAW_BUFFER0: 0x8825,
    NONE: 0,
    COLOR: 0x1800,
    TEXTURE0: 0x84C0,
    SCISSOR_BOX: 0x0C10,
    VIEWPORT: 0x0BA2,
  };
  const gl = new Proxy(GL, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'getParameter') {
        return (p) => {
          if (p === 0x1F02) return 'WebGL 2.0 (stub)';
          if (p === 0x1F01) return 'stub';
          if (p === 0x8B8C) return 'WebGL GLSL ES 3.00';
          if (p === 0x1F00) return 'stub';
          if (p === 0x1F03) return ['WEBGL_debug_renderer_info'];
          if (p === 0x0D3A) return new Int32Array([16384, 16384]);
          if (p === 0x8B9B || p === 0x8B9A) return 0x1401;
          return 4096;
        };
      }
      if (prop === 'getShaderPrecisionFormat') return () => ({ precision: 23, rangeMin: 127, rangeMax: 127 });
      if (prop === 'getExtension') return () => null;
      if (prop === 'getSupportedExtensions') return () => [];
      if (prop === 'getProgramParameter') return (prog, p) => (p === 0x8B86 || p === 0x8B89 ? 0 : true);
      if (prop === 'getActiveUniform') return () => ({ name: 'u', type: 0x1406, size: 1 });
      if (prop === 'getActiveAttrib') return () => ({ name: 'a', type: 0x1406, size: 1 });
      if (prop === 'getShaderParameter') return () => true;
      if (prop === 'getProgramInfoLog' || prop === 'getShaderInfoLog') return () => '';
      if (prop === 'getUniformLocation') return () => ({});
      if (prop === 'getAttribLocation') return () => 0;
      if (prop === 'createShader' || prop === 'createProgram' || prop === 'createBuffer' ||
        prop === 'createTexture' || prop === 'createFramebuffer' || prop === 'createRenderbuffer' ||
        prop === 'createVertexArray' || prop === 'createQuery' || prop === 'createSampler' ||
        prop === 'createTransformFeedback' || prop === 'fenceSync') {
        return () => ({});
      }
      if (prop === 'checkFramebufferStatus') return () => 0x8CD5;
      if (prop === 'getError') return () => 0;
      if (prop === 'isContextLost') return () => false;
      if (prop === 'getContextAttributes') return () => ({ alpha: true, antialias: true, depth: true, stencil: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false });
      if (prop === 'getActiveUniformBlockParameter') return () => 0;
      if (prop === 'getUniformBlockIndex') return () => 0;
      if (typeof prop === 'symbol') return undefined;
      return () => {};
    },
  });
  return gl;
}
