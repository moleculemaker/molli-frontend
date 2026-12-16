import {Component, NgZone, OnDestroy} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Router} from '@angular/router';
import {catchError, finalize, map, shareReplay, switchMap, take, takeUntil, tap} from 'rxjs/operators';

import {Message} from 'primeng/api';
import {NgHcaptchaService} from "ng-hcaptcha";

import {BackendService, ExampleKey} from 'src/app/services/backend.service';
import {TrackingService} from 'src/app/services/tracking.service';
import {UserInfoService} from "src/app/services/user-info.service";
import {Observable, of, Subject, Subscription} from "rxjs";
import {FilesService, JobsService, JobType} from "../../../api/mmli-backend/v1";

@Component({
  selector: 'app-configuration',
  templateUrl: './configuration.component.html',
  styleUrls: ['./configuration.component.scss']
})
export class ConfigurationComponent implements OnDestroy {
  get userInfo() {
    return this.userInfoService.userInfo;
  }

  userEmail: string = '';
  subscribeToEmail: boolean;

  disableCopyPaste = false; // can disable new jobs if traffic exceeds capacity
  hasBackendError = false;
  highTrafficMessages: Message[]; // TODO later: clean up messages code
  jobFailedMessages: Message[];

  inputMethods = [
    { label: 'Upload 2 Files', icon: 'pi pi-cloud-upload', value: 'copy_and_paste' },
    { label: 'Select an Example', icon: 'pi pi-table', value: 'use_example' },
  ];
  selectedInputMethod: 'copy_and_paste' | 'use_example' = 'copy_and_paste'; //this.inputMethods[0];

  fileUploadArray: any[] = []; //master list of files needing to be uploaded to the server (and stores results once completed)
  exampleFileArray: any[] = []; //master list of files for example case
  selectedFileToReview: any|null = null;

  jobId = '';
  pendingUploads = 0;
  isSubmitting = false;
  private pendingJobId$: Observable<string> | null = null;
  private readonly destroy$ = new Subject<void>();

  constructor(
    private router: Router,
    private httpClient: HttpClient,
    private backendService: BackendService,
    private jobsApi: JobsService,
    private hcaptchaService: NgHcaptchaService,
    private trackingService: TrackingService,
    private userInfoService: UserInfoService,
    private ngZone: NgZone,
    private filesApi: FilesService
  ) { }

  ngOnInit() {
    // If user is logged in, populate email field automatically
    this.userInfo.pipe(take(1), takeUntil(this.destroy$)).subscribe((userInfo) => {
      this.userEmail = userInfo?.email || '';
    });
    this.getExampleData();
    this.highTrafficMessages = [
      { severity: 'info', detail: 'Due to the overwhelming popularity of the Molli tool, we are temporarily unable to generate new libraries. As we increase our capacity, please feel free to explore the tool with the example data we have provided, and visit us again soon!' },
    ];
    this.jobFailedMessages = [
      { severity: 'error', detail: ''}
    ];

/*
      {type: 'core', status: 'processing', status_details: 'Checking for structures...', uploadedFile: {
        name: 'test.txt', size: 22
      }, results: [
        {label: 'YYYYY', warning: 'Duplicate Names: All of them will be deleted automatically for better results.'},
        {label: 'YYYYY', warning: 'Duplicate Names: All of them will be deleted automatically for better results.'},
        {label: 'AAAAA'},
        {label: 'BBBBB'},
        {label: 'CCCCC'},
        {label: 'DDDDD'},
        {label: 'EEEEE'},
        {label: 'FFFFF'},
      ]},
*/
    this.fileUploadArray = [
      {type: 'core', status: 'idle', status_details: '', uploadedFile: null, uploadSub: null as Subscription | null},
      {type: 'substituent', status: 'idle', status_details: '', uploadedFile: null, uploadSub: null as Subscription | null}
    ];
    this.exampleFileArray = [
      {type: 'core', status: 'success', status_details: 'Ready for execution', uploadedFile: {name: 'cores_example1.cdxml', size: 36742}},
      {type: 'substituent', status: 'success', status_details: 'Ready for execution', uploadedFile: {name: 'substituents_example1.cdxml', size: 33088}}
    ];
  }

  getExampleData() {
    // TODO FIXME
  }

  selectExample() {
    // TODO FIXME
    // this.trackingService.trackSelectExampleData(this.selectedExample.label);
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onInputMethodChange(): void {
    this.hasBackendError = false;
  }

  onUploadedFile(uploadedFile: File, file: any) {
    if (!uploadedFile) {
      return;
    }

    if (file.uploadSub && !file.uploadSub.closed) {
      file.uploadSub.unsubscribe();
    }

    this.hasBackendError = false;
    file.uploadedFile = uploadedFile;
    file.status = 'processing';
    file.status_details = 'Uploading file...';
    this.pendingUploads++;

    const sub = this.uploadStructureFile(uploadedFile).pipe(
      takeUntil(this.destroy$),
      finalize(() => {
        this.pendingUploads = Math.max(0, this.pendingUploads - 1);
        file.uploadSub = null;
      })
    ).subscribe({
      next: (resp) => {
        if (!this.jobId && resp?.jobID) {
          this.jobId = resp.jobID;
        }
        file.status = 'success';
        file.status_details = 'Ready for execution';
      },
      error: (err) => {
        console.error('Error uploading file:', err);
        file.uploadedFile = null;
        file.status = 'error';
        file.status_details = 'Upload failed';
        this.hasBackendError = true;
        const message = this.extractBackendErrorMessage(err);
        this.jobFailedMessages = [
          {
            severity: 'error',
            detail: `Failed to upload "${uploadedFile.name}" (${message}). Please try again.`
          }
        ];
      }
    });

    if (!sub.closed) {
      file.uploadSub = sub;
    }

//todo: change this to real data
    file.results = [
      {label: 'YYYYY', warning: 'Duplicate Names: All of them will be deleted automatically for better results.'},
      {label: 'YYYYY', warning: 'Duplicate Names: All of them will be deleted automatically for better results.'},
      {label: 'AAAAA'},
      {label: 'BBBBB'},
      {label: 'CCCCC'},
      {label: 'DDDDD'},
      {label: 'EEEEE'},
      {label: 'FFFFF'},
    ];
  }

  removeFile(file: any): void {
    if (file.uploadSub && !file.uploadSub.closed) {
      file.uploadSub.unsubscribe();
    }
    file.uploadSub = null;
    file.uploadedFile = null;
    file.status = 'idle';
    file.status_details = '';
    file.results = null;
    this.hasBackendError = false;

    if (this.fileUploadArray.every((item) => !item.uploadedFile && (!item.uploadSub || item.uploadSub.closed))) {
      this.jobId = '';
      this.pendingJobId$ = null;
    }
  }

  private uploadStructureFile(uploadedFile: File): Observable<any> {
    if (this.jobId) {
      return this.filesApi.uploadFileBucketNameUploadPost(JobType.Molli, uploadedFile, this.jobId);
    }
    if (this.pendingJobId$) {
      const currentPending$ = this.pendingJobId$;
      return currentPending$.pipe(
        map((jobId) => ({ jobId: jobId as string | undefined })),
        catchError(() => {
          // Clear failed job_id minting promise so this file can still upload independently.
          if (this.pendingJobId$ === currentPending$) {
            this.pendingJobId$ = null;
          }
          return of({ jobId: undefined as string | undefined });
        }),
        switchMap(({ jobId }) => {
          const targetJobId = jobId ?? (this.jobId || undefined);
          if (!targetJobId) {
            return this.uploadStructureFile(uploadedFile);
          }
          return this.filesApi.uploadFileBucketNameUploadPost(JobType.Molli, uploadedFile, targetJobId);
        })
      );
    }
    let pendingJobId$: Observable<string>;
    const firstUpload$ = this.filesApi.uploadFileBucketNameUploadPost(JobType.Molli, uploadedFile, this.jobId || undefined).pipe(
      tap((resp) => {
        if (!resp?.jobID) {
          throw new Error('Upload response did not include a jobID.');
        }
        this.jobId = resp.jobID;
      }),
      finalize(() => {
        if (this.pendingJobId$ === pendingJobId$) {
          this.pendingJobId$ = null;
        }
      }),
      shareReplay({ bufferSize: 1, refCount: true })
    );
    pendingJobId$ = firstUpload$.pipe(
      map((resp) => resp.jobID as string)
    );
    this.pendingJobId$ = pendingJobId$;
    return firstUpload$;
  }

  areAllFilesUploaded(): boolean {
    return this.fileUploadArray.length === 2 && this.fileUploadArray.every((file) => !!file.uploadedFile);
  }

  isSubmitDisabled(): boolean {
    if (this.isSubmitting) {
      return true;
    }
    if (this.selectedInputMethod === 'use_example') {
      return false;
    }
    if (this.disableCopyPaste) {
      return true;
    }
    if (this.selectedInputMethod === 'copy_and_paste') {
      return !this.areAllFilesUploaded() || this.pendingUploads > 0 || !this.jobId;
    }
    return true;
  }

  hasAnyFileBeenUploaded(): boolean {
    return this.fileUploadArray.some((obj) => !!obj.uploadedFile);
  }

  reviewResults(file:any) {
    this.selectedFileToReview = file;
  }

  submitData() {
    if (this.isSubmitting) {
      return;
    }
    this.hasBackendError = false;

    // if the user uses example file, return precompiled result
    // else send sequence to backend, jump to results page
    if (this.selectedInputMethod == 'use_example') {
      this.isSubmitting = true;
      return this.backendService.getExampleJobPostResponse(ExampleKey.EXAMPLE1).pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.isSubmitting = false;
        })
      ).subscribe({
        next: (data) => {
          this.router.navigate(['/results', data.jobId]);
        },
        error: (error) => this.handleJobSubmissionError(error),
      });
    } else {
      const data = this.parseUserInput();
      if (!data.cores || !data.subs) {
        this.hasBackendError = true;
        this.jobFailedMessages = [
          { severity: 'error', detail: 'Please upload both a Core Structures file and a Substituent Structures file before submitting.' }
        ];
        return;
      }
      if (!this.jobId || this.pendingUploads > 0) {
        this.hasBackendError = true;
        this.jobFailedMessages = [
          { severity: 'error', detail: 'Please wait for both file uploads to finish before submitting.' }
        ];
        return;
      }
      console.log(`Submitting MOLLI job:`, data);
      this.isSubmitting = true;
      return this.jobsApi.createJobJobTypeJobsPost(JobType.Molli, {
        job_id: this.jobId,
        run_id: '',   // TODO: support multiple runs?
        job_info: JSON.stringify({
          CORES_FILE_NAME: data.cores.name,
          SUBS_FILE_NAME: data.subs.name,
        }),
        email: (this.userEmail || '').trim(),
      }).pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.isSubmitting = false;
        })
      ).subscribe({
        next: (resp) => {
          this.router.navigate(['/results', resp?.job_id || this.jobId]);
        },
        error: (error) => this.handleJobSubmissionError(error),
      });
    }
  }

  parseUserInput() {
    const cores = this.fileUploadArray[0].uploadedFile;
    const subs = this.fileUploadArray[1].uploadedFile;

    return { cores, subs };
  }

  extractBackendErrorMessage(error: any): string {
    const detail = error?.error?.detail;
    if (typeof detail === 'string' && detail.trim()) {
      return detail.trim();
    }
    if (Array.isArray(detail) && detail.length > 0) {
      return detail.map((item: any) => item?.msg || JSON.stringify(item)).join('; ');
    }
    return error?.error?.message || error?.error?.error || error?.message || 'an unexpected error';
  }

  handleJobSubmissionError(error: any): void {
    const message = this.extractBackendErrorMessage(error);
    this.ngZone.run(() => {
      console.error('Error submitting MOLLI job:', message);
      this.hasBackendError = true;
      this.jobFailedMessages = [
        {
          severity: 'error',
          detail: 'Job failed due to ' + message + '. Please try again, or click the feedback link at the bottom of the page to report a problem.'
        }
      ];
    });
  }

  subscribeMailingList() {
    const request$ = this.subscribeToEmail
      ? this.backendService.addEmail(this.userEmail)
      : this.backendService.removeEmail(this.userEmail);
    request$.pipe(takeUntil(this.destroy$)).subscribe({
      error: (err) => console.error('Failed to update mailing list subscription:', err),
    });
  }

}
