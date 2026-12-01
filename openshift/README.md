# Deploy the Exercise 4 agent

Use the Rahti project from Exercise 2. These names are `exercise-4-*`. Applying them does not replace the Exercise 2 or Exercise 3 deployments.

Leave `exercise-2-web` running. Leave `exercise-3-fastapi` running. The MCP pod calls it at `http://exercise-3-fastapi:8000`. The course key is the one already stored in `exercise-3-access`. The Aitta token is the one already stored in `exercise-2-aitta`.

```bash
oc project <your-project>

oc create secret generic exercise-4-access \
  --from-literal=COURSE_PASSWORD='<password you chose>'

oc apply -f openshift/buildconfigs.yaml
oc apply -f openshift/services.yaml
oc apply -f openshift/deployment-agent.yaml
oc apply -f openshift/deployment-mcp.yaml
oc apply -f openshift/deployment-web.yaml
oc apply -f openshift/route.yaml

oc start-build exercise-4-agent --from-dir=. --follow
oc start-build exercise-4-mcp --from-dir=. --follow
oc start-build exercise-4-web --from-dir=. --follow
```

Run the three `oc start-build` commands from the repository root, one at a time. On this Rahti project each build pod is charged 500m CPU, and the project limit is 4 CPU. Wait until the previous `*-build` pod is gone before you start the next. Pods created by `oc apply` hold their CPU limit while they are in `ImagePullBackOff`.

`oc start-build --follow` can exit with `Unable to connect to the server: unexpected EOF` while the build is still `New`. Run `oc describe build <name>`. When it says `CannotCreateBuildPod` or `exceeded quota`, wait for the previous build pod to disappear, or scale BentoML to zero as below. Start that build again after the quota line is gone.

After you edit `mcp_server/predict_quality.py`, build the MCP image again. The agent image does not contain that file.

`oc get route exercise-4-web` prints the host. `deployment.txt` is one line:

```text
web https://<host>
```

If a new pod stays `Pending`, or a build stays `New` with `exceeded quota`, scale the Exercise 3 BentoML deployment to zero. Leave FastAPI running. That frees 500m. The quota failure is on the build, and `oc get pods` does not show a build that was never created.

```bash
oc scale deployment/exercise-3-bentoml --replicas=0
```
