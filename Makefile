.PHONY: run install

run:
	@node -e 'if (Number(process.versions.node.split(".")[0]) < 22) { console.error("ScopeVerdict requires Node.js 22 or newer (found " + process.version + ")."); process.exit(1); }'
	@if [ ! -x node_modules/.bin/tsx ]; then \
		echo "Dependencies are missing; installing from package-lock.json..."; \
		$(MAKE) install; \
	fi
	npm run dev

install:
	npm ci --legacy-peer-deps
