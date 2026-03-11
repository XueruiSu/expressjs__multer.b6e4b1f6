function removeUploadedFiles (uploadedFiles, remove, cb) {
  var length = uploadedFiles.length
  var errors = []

  if (length === 0) return cb(null, errors)

  function handleFile (idx) {
    if (idx >= length) {
      return cb(null, errors)
    }

    remove(uploadedFiles[idx], function (err) {
      if (err) {
        errors.push(err)
      }
      handleFile(idx + 1)
    })
  }

  handleFile(0)
}

module.exports = removeUploadedFiles
