# Deploy the Exercise 5 application

Use the Rahti project from Exercise 2. These names are `exercise-5-*`. Applying them does not replace the Exercise 2 deployments.

Leave `exercise-2-web` running if needed. The MCP pod calls the FastAPI server at `http://exercise-5-fastapi:8000`. The course key is stored in `exercise-5-access`. The Aitta token is stored in `exercise-2-aitta`.

```bash
oc project <your-project>

oc create secret generic exercise-5-access \
  --from-literal=COURSE_KEY='<course key you chose>' \
  --from-literal=COURSE_PASSWORD='<password you chose>'

oc apply -f openshift/buildconfigs.yaml
oc apply -f openshift/services.yaml
oc apply -f openshift/deployment-fastapi.yaml
oc apply -f openshift/deployment-agent.yaml
oc apply -f openshift/deployment-mcp.yaml
oc apply -f openshift/deployment-web.yaml
oc apply -f openshift/route.yaml

oc start-build exercise-5-agent --from-dir=. --follow
oc start-build exercise-5-mcp --from-dir=. --follow
oc start-build exercise-5-web --from-dir=. --follow
oc start-build exercise-5-fastapi --from-dir=. --follow
```

Run the four `oc start-build` commands from the repository root, one at a time. On this Rahti project each build pod is charged 500m CPU, and the project limit is 4 CPU. Wait until the previous `*-build` pod is gone before you start the next. Pods created by `oc apply` hold their CPU limit while they are in `ImagePullBackOff`.

`oc start-build --follow` can exit with `Unable to connect to the server: unexpected EOF` while the build is still `New`. Run `oc describe build <name>`. When it says `CannotCreateBuildPod` or `exceeded quota`, wait for the previous build pod to disappear. Start that build again after the quota line is gone.

After you edit `mcp_server/predict_quality.py`, build the MCP image again. The agent image does not contain that file.

`oc get route exercise-5-web` prints the host. `deployment.txt` is one line:

```text
web https://<host>
```

