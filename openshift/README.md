# Deploy the Exercise 5 application

The MCP pod calls the FastAPI server at `http://exercise-5-fastapi:8000`.
The mobile postal route exposes only the MCP service's authenticated lookup
endpoint; the MCP protocol and other tools remain internal. The course key is
stored in `exercise-5-access`. The Aitta token is stored in `exercise-5-aitta`.

```bash
oc project <your-project>

oc create secret generic exercise-5-access \
  --from-literal=COURSE_KEY='<course key you chose>' \
  --from-literal=COURSE_PASSWORD='<password you chose>'

oc create secret generic exercise-5-aitta \
  --from-literal=AITTA_API_KEY='<token given in class>'
```

In GitHub, add these Actions repository secrets:

- `OPENSHIFT_SERVER`: the OpenShift API URL
- `OPENSHIFT_TOKEN`: a token with permission to update and build the Exercise 5 project
- `OPENSHIFT_PROJECT`: the Rahti/OpenShift project name

```bash
oc apply -f openshift/buildconfigs.yaml
oc apply -f openshift/services.yaml
oc apply -f openshift/route.yaml
oc apply -f services/fastapi/deployment.yaml
oc apply -f services/agent/deployment.yaml
oc apply -f services/mcp/deployment.yaml
oc apply -f services/web/deployment.yaml
```

Each service lives under `services/<service>/`, including its deployment manifest. GitHub Actions has one workflow per service and a configuration-only workflow for shared OpenShift YAML. Configure `OPENSHIFT_SERVER`, `OPENSHIFT_TOKEN`, and `OPENSHIFT_PROJECT` as repository secrets. A push to `main` under a service directory runs only that service's workflow. Changes to shared BuildConfig, Service, or Route YAML only apply configuration; they do not build images. Use **Actions → Run workflow** to deploy one service manually. OpenShift clones the exact pushed commit, builds its image, and rolls out the matching Deployment.

To build from a local checkout, run the command from the repository root. The BuildConfig's `dockerfilePath` is relative to the uploaded source root:

```bash
oc start-build exercise-5-agent --from-dir=. --follow
```

`oc get route exercise-5-web` prints the host. Save it to `services/web/deployment.txt` as one line:

```text
web https://<host>
```

## Service account for GitHub Actions with never expired token

Setup:

```bash
oc create sa github-actions-deployer
oc adm policy add-role-to-user edit "system:serviceaccount:ai-mlops-course-project-2:github-actions-deployer" 
oc create secret generic github-actions-secret --type=kubernetes.io/service-account-token --dry-run=client -o yaml | oc annotate --local -f - kubernetes.io/service-account.name=github-actions-deployer -o yaml | oc apply -f -
```

Extract the token:

```bash
oc get secret github-actions-secret -o jsonpath='{.data.token}' | base64 -d
```

Then replace the `OPENSHIFT_TOKEN` with the token acquired.

## Postal lookup API

`POST /postal-codes/lookup` accepts `{"area":"Punavuori"}` and returns
`{"matches":[{"postal_code":"00120","label":"00120  Punavuori - Bulevardi (Helsinki)"}, ...]}`.
Matching is case-insensitive substring search over the shipped area names;
postal codes remain strings, and no matches returns an empty list. Blank
queries are rejected. Set `X-Course-Key` when `COURSE_KEY` is configured.

The mobile app calls `POST /mobile/postal-codes/lookup` on the MCP postal
route with the same body and response shape. That endpoint requires a
configured course key and the `X-Course-Key` header, and dispatches only the
MCP lookup tool. It reports an error if FastAPI or the source mapping is
unavailable. Obtain its hostname with `oc get route exercise-5-mcp-postal`
and configure its HTTPS origin as the MCP lookup base URL in mobile Settings.

