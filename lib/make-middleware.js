var is = require('type-is')
var Busboy = require('busboy')
var appendField = require('append-field')

var Counter = require('./counter')
var MulterError = require('./multer-error')
var FileAppender = require('./file-appender')
var removeUploadedFiles = require('./remove-uploaded-files')

function drainStream (stream) {
  stream.on('readable', () => {
    while (stream.read() !== null) {}
  })
}

function makeMiddleware (setup) {
  return function multerMiddleware (req, res, next) {
    if (!is(req, ['multipart'])) {
      return next()
    }

    var options = setup()
    var limits = options.limits
    var storage = options.storage
    var fileFilter = options.fileFilter
    var fileStrategy = options.fileStrategy
    var preservePath = options.preservePath

    req.body = Object.create(null)

    var busboy
    try {
      busboy = new Busboy({ headers: req.headers, limits: limits, preservePath: preservePath })
    } catch (err) {
      return next(err)
    }

    var appender = new FileAppender(fileStrategy, req)
    var isDone = false
    var readFinished = false
    var errorOccurred = false
    var pendingWrites = new Counter()
    var uploadedFiles = []

    function done (err) {
      if (isDone) return
      isDone = true

      req.unpipe(busboy)
      drainStream(req)
      busboy.removeAllListeners()

      if (err) {
        errorOccurred = true
        return removeUploadedFiles(uploadedFiles, function () {
          next(err)
        })
      }

      next()
    }

    function indicateDone () {
      if (readFinished && pendingWrites.isZero() && !isDone) {
        done()
      }
    }

    function abortWithError (err) {
      if (errorOccurred) return
      errorOccurred = true
      done(err)
    }

    busboy.on('field', function (fieldname, value, fieldnameTruncated, valueTruncated) {
      if (fieldnameTruncated) return abortWithError(new MulterError('LIMIT_FIELD_KEY'))
      if (valueTruncated) return abortWithError(new MulterError('LIMIT_FIELD_VALUE', fieldname))

      appendField(req.body, fieldname, value)
    })

    busboy.on('file', function (fieldname, fileStream, filename, encoding, mimetype) {
      if (!filename) return drainStream(fileStream)

      pendingWrites.increment()

      var file = {
        fieldname: fieldname,
        originalname: filename,
        encoding: encoding,
        mimetype: mimetype
      }

      var placeholder = appender.insertPlaceholder(file)

      fileFilter(req, file, function (err, acceptFile) {
        if (err) {
          pendingWrites.decrement()
          return abortWithError(err)
        }

        if (!acceptFile) {
          pendingWrites.decrement()
          drainStream(fileStream)
          return indicateDone()
        }

        storage._handleFile(req, file, function (err, info) {
          if (err) {
            pendingWrites.decrement()
            return abortWithError(err)
          }

          if (info) {
            Object.assign(file, info)
            uploadedFiles.push(file)
            appender.removePlaceholder(placeholder)
            appender.insertFile(file)
          }

          pendingWrites.decrement()
          indicateDone()
        })
      })

      fileStream.on('limit', function () {
        abortWithError(new MulterError('LIMIT_FILE_SIZE', fieldname))
      })
    })

    busboy.on('partsLimit', function () {
      abortWithError(new MulterError('LIMIT_PART_COUNT'))
    })

    busboy.on('filesLimit', function () {
      abortWithError(new MulterError('LIMIT_FILE_COUNT'))
    })

    busboy.on('fieldsLimit', function () {
      abortWithError(new MulterError('LIMIT_FIELD_COUNT'))
    })

    busboy.on('finish', function () {
      readFinished = true
      indicateDone()
    })

    busboy.on('error', function (err) {
      abortWithError(err)
    })

    req.pipe(busboy)
  }
}

module.exports = makeMiddleware
