function removeUploadedFiles (uploadedFiles, remove, cb) {
	if (!uploadedFiles || (Array.isArray(uploadedFiles) && uploadedFiles.length === 0)) {
		return cb(null)
	}

	const files = Array.isArray(uploadedFiles) ? uploadedFiles : [uploadedFiles]
	let pending = files.length
	let hasError = false

	files.forEach(function (file) {
		if (!file || !file.path) {
			pending--
			if (pending === 0 && !hasError) {
				cb(null)
			}
			return
		}

		remove(file.path, function (err) {
			if (err && !hasError) {
				hasError = true
				return cb(err)
			}
			pending--
			if (pending === 0 && !hasError) {
				cb(null)
			}
		})
	})
}

module.exports = removeUploadedFiles
