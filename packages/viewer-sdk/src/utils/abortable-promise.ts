/**
 * AbortablePromise: A quick & dirty wrapper for JavaScript's Promise class that allows the underlying
 * asynchronous operation to be cancelled. It is only meant for simple situations where no complex promise
 * chaining or merging occurs. It needs a significant amount of work to truly replicate the full
 * functionality of JavaScript's Promise class. Look at Util.fetchWithProgress() for example usage.
 *
 * This class was primarily added to allow splat scene downloads to be cancelled. It has not been tested
 * very thoroughly and the implementation is kinda janky. If you can at all help it, please avoid using it :)
 */
export class AbortablePromise {
  static idGen = 0;
  promise: Promise<any>;
  abortHandler: (reason: any) => void;
  id: number;

  constructor(
    promiseFunc: (resolve: (...args: any[]) => void, reject: (error: any) => void) => void,
    abortHandler: (reason: any) => void,
  ) {
    let resolver: ((...args: any[]) => void) | undefined;
    let rejecter: ((error: any) => void) | undefined;
    this.promise = new Promise((resolve, reject) => {
      resolver = resolve;
      rejecter = reject;
    });

    const promiseResolve = resolver!.bind(this);
    const promiseReject = rejecter!.bind(this);

    const resolve = (...args: any[]) => {
      promiseResolve(...args);
    };

    const reject = (error: any) => {
      promiseReject(error);
    };

    promiseFunc(resolve.bind(this), reject.bind(this));
    this.abortHandler = abortHandler;
    this.id = AbortablePromise.idGen++;
  }

  then(onResolve: (...args: any[]) => any) {
    return new AbortablePromise((resolve: (...args: any[]) => void, reject: (error: any) => void) => {
      this.promise = this.promise
        .then((...args) => {
          const onResolveResult = onResolve(...args);
          if (onResolveResult instanceof Promise || onResolveResult instanceof AbortablePromise) {
            onResolveResult.then((...args2: any[]) => {
              resolve(...args2);
            });
          } else {
            resolve(onResolveResult);
          }
        })
        .catch((error) => {
          reject(error);
        });
    }, this.abortHandler);
  }

  catch(onFail: (error: any) => void) {
    return new AbortablePromise((resolve: (...args: any[]) => void) => {
      this.promise = this.promise
        .then((...args) => {
          resolve(...args);
        })
        .catch(onFail);
    }, this.abortHandler);
  }

  abort(reason: any) {
    if (this.abortHandler) this.abortHandler(reason);
  }
}

export class AbortedPromiseError extends Error {
  constructor(msg: string) {
    super(msg);
  }
}
