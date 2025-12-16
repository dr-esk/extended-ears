module.exports = function(grunt) {
  grunt.initConfig({
    clean: {
      pre_build: {
        src: ['dist/']
      },
      post_build: {
        src: ['dist/app.js', 'dist/debugger/debugger.js'] 
      }
    },
    replace: {
      dev: {
        options: {
          patterns: [{
            match: /wss:\/\//g,
            replacement: 'ws://'
          }]
        },
        src: 'public/app.js',
        dest: 'public/app.js'
      },
      dev_debugger: {
        options: {
          patterns: [{
            match: /wss:\/\//g,
            replacement: 'ws://'
          }]
        },
        src: 'public/debugger/debugger.js',
        dest: 'public/debugger/debugger.js'
      },
      prod_js: {
        options: {
          patterns: [{
            match: /ws:\/\//g,
            replacement: 'wss://'
          }]
        },
        src: 'public/app.js',
        dest: 'dist/app.js' 
      },
      prod_debugger_js: {
        options: {
          patterns: [{
            match: /ws:\/\//g,
            replacement: 'wss://'
          }]
        },
        src: 'public/debugger/debugger.js',
        dest: 'dist/debugger/debugger.js'
      },
    prod_html: {
        options: {
          patterns: [{
            match: /app\.js/,
            replacement: 'app.min.js'
          }, {
            match: /style\.css/,
            replacement: 'style.min.css'
          }]
        },
        src: 'public/index.html',
        dest: 'dist/index.html'
      },
      prod_debugger_html: {
        options: {
          patterns: [{
            match: /debugger\.js/,
            replacement: 'debugger.min.js'
          }, {
            match: /debugger\.css/,
            replacement: 'debugger.min.css'
          }]
        },
        src: 'public/debugger/debugger.html',
        dest: 'dist/debugger/debugger.html'
      }
    },
    uglify: {
      build: {
        options: {
          mangle: { toplevel: true },
          compress: { drop_console: true },
          output: { comments: false }
        },
        files: {
          'dist/app.min.js': ['dist/app.js'],
          'dist/debugger/debugger.min.js': ['dist/debugger/debugger.js']
        }
      }
    },
    cssmin: {
      build: {
        files: {
          'dist/style.min.css': ['public/style.css'],
          'dist/debugger/debugger.min.css': ['public/debugger/debugger.css']
        }
      }
    },
    htmlmin: {
      build: {
        options: {
          removeComments: true,
          collapseWhitespace: true,
        },
       files: {
          'dist/index.html': ['dist/index.html'],
          'dist/debugger/debugger.html': ['dist/debugger/debugger.html']
        }
      }
    }
  });
  grunt.loadNpmTasks('grunt-contrib-clean');
  grunt.loadNpmTasks('grunt-replace');
  grunt.loadNpmTasks('grunt-contrib-uglify');
  grunt.loadNpmTasks('grunt-contrib-cssmin');
  grunt.loadNpmTasks('grunt-contrib-htmlmin');

  grunt.registerTask('dev', [
    'replace:dev_app',
    'replace:dev_debugger'
  ]);
  
  grunt.registerTask('default', [
    'clean:pre_build',
    'replace:prod_html',
    'replace:prod_debugger_html',
    'replace:prod_js',
    'replace:prod_debugger_js',
    'uglify',
    'cssmin',
    'htmlmin',
    'clean:post_build'
  ]);
};